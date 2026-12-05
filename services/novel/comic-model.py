# SPDX-License-Identifier: GPL-3.0-or-later
"""Local, line-level manga OCR. Coordinates are in the unrotated PDF page image."""
import base64
from io import BytesIO
import json
import math
import os
from pathlib import Path
import re
import sys
import unicodedata
from itertools import product
from difflib import SequenceMatcher

if __name__ == "__main__" and len(sys.argv)>1:
    sys.path.insert(0,str(Path(sys.argv[1]) / "pylib"))
if os.name == "nt":
    import ctypes
    kernel = ctypes.windll.kernel32
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    kernel.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    kernel.SetPriorityClass(kernel.GetCurrentProcess(), 0x4000)  # BELOW_NORMAL_PRIORITY_CLASS

import cv2
import numpy as np
from PIL import Image, ImageOps


def onnx_session(path, threads):
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    # The detector's weights hold denormal numbers. Computing with them takes several times as long.
    options.add_session_config_entry("session.set_denormal_as_zero", "1")
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


class CharacterReader:
    """Local ONNX character detection using the model's documented input and output."""
    def __init__(self, folder):
        config = json.loads((folder / "config.json").read_text(encoding="utf8"))
        letters = json.loads((folder / "vocab.json").read_text(encoding="utf8"))["characters"]
        self.vocab = letters + [""] * (config["n_cls"] - len(letters))
        self.vocab += ["".join(chars) for n in (2, 3) for chars in product("!?", repeat=n)]
        self.session = onnx_session(folder / "model.onnx", 2)

    def read(self, image):
        h, w = image.shape
        if min(h, w) < 3:
            return []
        low, high = 0, 4096 / max(h, w)
        for _ in range(28):
            scale = (low + high) / 2
            if math.ceil(h * scale / 16) * math.ceil(w * scale / 16) <= 256:
                low = scale
            else:
                high = scale
        rw, rh = max(1, round(w*low)), max(1, round(h*low))
        shaped = np.asarray(Image.fromarray(image).resize((rw, rh), Image.Resampling.BICUBIC))
        edge = np.concatenate((shaped[0], shaped[-1], shaped[:, 0], shaped[:, -1]))
        padded = np.full((math.ceil(rh/16)*16, math.ceil(rw/16)*16), np.median(edge), np.float32)
        padded[:rh, :rw] = shaped
        pixels = np.repeat(padded[None, None], 3, axis=1)
        boxes, scores, ids, order = self.session.run(["boxes", "scores", "ids", "order"], {"img": pixels})
        ratios = np.array([w/rw, h/rh, w/rw, h/rh])
        return [(self.vocab[int(ids[i])], boxes[i]*ratios, float(scores[i])) for i in order]


class LineReader:
    """Manga OCR through ONNX Runtime: ViT encoder, then greedy decoding with the model's own generation rules."""
    START, END, MAX_LENGTH, NO_REPEAT = 2, 3, 92, 3

    def __init__(self, folder, threads):
        self.vocab = (folder / "vocab.txt").read_text(encoding="utf8").split("\n")
        self.encoder = onnx_session(folder / "encoder_model_int8.onnx", threads)
        self.decoder = onnx_session(folder / "decoder_model_int8.onnx", threads)

    def text(self, tokens):
        text = "".join(self.vocab[token].removeprefix("##") for token in tokens if token > 4)
        text = "".join(text.split()).replace("…", "...")
        text = re.sub("[・.]{2,}", lambda run: "." * len(run[0]), text)
        # Manga OCR prints ASCII and half-width kana at full width.
        return "".join(chr(ord(c) + 0xFEE0) if "!" <= c <= "~" else unicodedata.normalize("NFKC", c)
                       if "｡" <= c <= "ﾟ" else c for c in text)

    def read(self, images):
        """Return (text, confidence) for each image."""
        pixels = np.stack([np.asarray(image.convert("L").resize((224, 224), Image.Resampling.BILINEAR), np.float32)
                           for image in images])
        pixels = np.repeat(pixels[:, None] / 127.5 - 1, 3, axis=1)
        states = self.encoder.run(None, {"pixel_values": pixels})[0]
        ids = np.full((len(images), 1), self.START, np.int64)
        scores = np.zeros((len(images), 0), np.float32)
        active = np.ones(len(images), bool)
        while active.any() and ids.shape[1] < self.MAX_LENGTH:
            logits = self.decoder.run(None, {"input_ids": ids, "encoder_hidden_states": states})[0][:, -1]
            logits = logits - logits.max(axis=1, keepdims=True)
            logits -= np.log(np.exp(logits).sum(axis=1, keepdims=True))
            size = self.NO_REPEAT
            for row in np.flatnonzero(active):
                prior = ids[row].tolist()
                for start in range(len(prior) - size + 1):
                    if prior[start:start + size - 1] == prior[len(prior) - size + 1:]:
                        logits[row, prior[start + size - 1]] = -np.inf
            chosen = np.where(active, logits.argmax(axis=1), 0)
            scores = np.c_[scores, np.where(active, logits[np.arange(len(images)), chosen], 0)]
            ids = np.c_[ids, chosen]
            active &= chosen != self.END
        results = []
        for row, row_scores in zip(ids, scores):
            text = self.text(row[1:].tolist())
            results.append((text, float(np.exp(row_scores[:len(text)].mean())) if text else 0.0))
        return results


def lexical(value):
    return any(c.isalnum() or c in "々〆〇ー" for c in value)


def normalized(value):
    return unicodedata.normalize("NFKC", value)


def latin_width(value):
    return re.sub(r"[Ａ-Ｚａ-ｚ０-９]+", lambda match: normalized(match[0]), value)


def latin_hints(text, observed, line):
    def spans(value):
        return [match for match in re.finditer(r"[A-Za-z0-9]{2,}",value) if re.search(r"[A-Za-z]",match[0])]
    observed_text=""
    glyph_at={}
    for char,box,score in observed:
        char=latin_width(char)
        if len(char)==1 and score>=.32:
            glyph_at[len(observed_text)]=box
        observed_text+=char
    source,seen=spans(latin_width(text)),spans(observed_text)
    if not seen or len(seen)>6:
        return []
    pairs=[(x.start(),x.end(),y.start(),y.end(),False) for x,y in zip(source,seen)] if len(source)==len(seen) else []
    opcodes=SequenceMatcher(a=latin_width(text),b=observed_text,autojunk=False).get_opcodes()
    for index,(operation,a,b,c,d) in enumerate(opcodes):
        if (operation!="replace" or not 1<=b-a<=6 or not re.search(r"[ぁ-ゖァ-ヺ㐀-鿿]",text[a:b]) or
                not re.fullmatch(r"[A-Za-z]{3,16}",observed_text[c:d])):
            continue
        adjacent=opcodes[max(0,index-1):index]+opcodes[index+1:index+2]
        if any(tag=="equal" and j-i>=2 for tag,i,j,_,_ in adjacent):
            pairs.append((a,b,c,d,True))
    raw=line["_raster"] if line["_tone"]>=110 else 255-line["_raster"]
    height,width=raw.shape
    hints=[]
    for start,end,first,last,script_change in pairs:
        printed,detected=latin_width(text)[start:end],observed_text[first:last]
        boxes=[glyph_at.get(index) for index in range(first,last)]
        if printed==detected or any(box is None for box in boxes) or len(boxes)>24:
            continue
        x=min(box[0] for box in boxes)*width
        y=min(box[1] for box in boxes)*height
        right=max(box[0]+box[2] for box in boxes)*width
        bottom=max(box[1]+box[3] for box in boxes)*height
        border=max(1,round(line["_depth"]*.16))
        image=raw[max(0,int(y)-border):min(height,math.ceil(bottom)+border),
                  max(0,int(x)-border):min(width,math.ceil(right)+border)]
        if not image.size or max(image.shape)>900:
            continue
        crop=Image.fromarray(image)
        if line["vertical"]:
            crop=crop.transpose(Image.Transpose.ROTATE_90)
        crop=crop.resize((max(1,min(960,round(crop.width*52/crop.height))),52),Image.Resampling.LANCZOS)
        image=BytesIO()
        Image.fromarray(np.pad(np.asarray(crop),12,constant_values=255)).save(image,format="PNG")
        hints.append({"start":start,"end":end,"source":printed,"seen":detected,"scriptChange":script_change,
                      "image":base64.b64encode(image.getvalue()).decode("ascii"),"boxes":boxes})
    return hints


def character_crop(reader, line, narrow=False):
    raw = line["_raster"]
    height, width = raw.shape
    x, y, w, h = line["fit"]
    depth = line["_depth"]
    margin = max(3, round(depth * (.55 if narrow else .17)))
    left, top = round(x*width)-margin, round(y*height)-margin
    right, bottom = round((x+w)*width)+margin, round((y+h)*height)+margin
    vertical = line["vertical"]
    if narrow:
        lo,hi = line["_lane"]
        if vertical:
            left,right = lo,hi
            top=min(top,round((height-line["_length"])/2)-margin)
            bottom=max(bottom,round((height+line["_length"])/2)+margin)
        else:
            top,bottom = lo,hi
            left=min(left,round((width-line["_length"])/2)-margin)
            right=max(right,round((width+line["_length"])/2)+margin)
    left, top = max(0,left), max(0,top)
    right, bottom = min(width,right), min(height,bottom)
    image = raw[top:bottom, left:right]
    if line["_tone"] < 110:
        image = 255-image
    results = []
    for char, box, score in reader.read(image):
        if not char or not np.isfinite(box).all():
            continue
        x0,y0,x1,y1 = np.clip(box+[left,top,left,top],0,[width,height,width,height])
        if x1<=x0 or y1<=y0:
            continue
        results.append((char, [x0/width,y0/height,(x1-x0)/width,(y1-y0)/height], score))
    return results


def align_characters(text, observed, vertical):
    units = text_units(text)
    source = [i for i, char in enumerate(units) if lexical(char)]
    target = [glyph for glyph in observed if lexical(glyph[0])]
    axes = 1 if vertical else 0
    across = 1-axes
    centers = [rect[axes]+rect[axes+2]/2 for _,rect,_ in target]
    cross = [rect[across]+rect[across+2]/2 for _,rect,_ in target]
    if any(a>=b for a,b in zip(centers,centers[1:])):
        return None
    if len(cross)>2 and max(cross)-min(cross)>np.median([r[across+2] for _,r,_ in target])*1.20:
        return None
    a = [normalized(units[i]) for i in source]
    b = [normalized(glyph[0]) for glyph in target]
    result = [None]*len(units)
    if a==b and len(observed)==len(units) and all(normalized(x)==normalized(g[0]) for x,g in zip(units,observed)):
        for i, (_,rect,score) in enumerate(observed):
            if score>=.43:
                result[i] = rect
    matches = 0
    for match in SequenceMatcher(a=a,b=b,autojunk=False).get_matching_blocks():
        for j in range(match.size):
            i = source[match.a+j]
            _,rect,score = target[match.b+j]
            if score>=.43:
                result[i] = rect
                matches+=1
    return result, matches, len(source), len(target)


def match_characters(reader, line, text, confidence):
    observed = character_crop(reader,line)
    vertical=line["vertical"]
    along = 1 if vertical else 0
    extent=line["_raster"].shape[0 if vertical else 1]
    aligned = align_characters(text,observed,vertical)
    last=max((box[along]+box[along+2] for char,box,_ in observed if lexical(char)),default=0)*extent
    short_tail=bool(re.search(r"[。!?！？]$",text)) and 3<=sum(lexical(char) for char in text)<=12 and (
        (extent+line["_length"])/2-last>line["_depth"]*.52)
    if short_tail or aligned is None or aligned[1] < aligned[2] or aligned[3] != aligned[2]:
        def quality(match):
            return (-1,0) if match is None else (match[1], -abs(match[3]-match[2]))
        vertical = line["vertical"]
        across, along = (0,1) if vertical else (1,0)
        cross_size = line["_raster"].shape[1 if vertical else 0]
        center = lambda glyph,axis: glyph[1][axis]+glyph[1][axis+2]/2
        lanes = []
        for glyph in sorted(observed,key=lambda item:center(item,across)):
            if not lanes or center(glyph,across)-center(lanes[-1][0],across)>line["_depth"]*.63/cross_size:
                lanes.append([])
            lanes[-1].append(glyph)
        candidates = [sorted(lane,key=lambda item:center(item,along)) for lane in lanes
                      if sum(lexical(char) for char,_,_ in lane)>=2 and abs(np.median([center(g,across) for g in lane])-.5)
                      <=line["_depth"]*.90/cross_size]
        tight = character_crop(reader,line,True)
        if short_tail:
            candidate="".join(char for char,_,_ in tight)
            mark=re.search(r"[。!?！？]+$",text)
            stem=normalized(text[:mark.start()])
            recovered=re.sub(r"[。!?！？]+$","",normalized(candidate))
            verified=align_characters(candidate,tight,vertical)
            extra=[score for char,box,score in tight if lexical(char) and
                   (box[along]+box[along+2]/2)*extent>=last]
            if (recovered.startswith(stem) and 1<=len(recovered)-len(stem)<=2 and
                    verified and verified[1]==verified[2] and extra and min(extra)>=.63):
                text=re.sub(r"[。!?！？]+$","",candidate)+mark[0]
                observed=tight
                aligned=align_characters(text,observed,vertical)
        candidates.append(tight)
        for crop in candidates:
            other = align_characters(text,crop,vertical)
            if quality(other)>quality(aligned):
                observed, aligned = crop, other
        text, observed = resolve_transcript(line,text,confidence,observed,tight)
        aligned = align_characters(text,observed,vertical)
    candidate = "".join(glyph[0] for glyph in observed)
    details = {"text": latin_width(text)}
    if candidate and normalized(candidate)!=normalized(text):
        details["candidate"] = candidate
    if aligned and aligned[1]:
        boxes,matches,length,coverage = aligned
        if matches>=max(1,length*.60):
            details["charMode"] = "exact" if matches==length==coverage else "partial"
            details["charBoxes"] = boxes
            hints = latin_hints(details["text"],observed,line)
            if hints:
                details["latinHints"] = hints
            if details["charMode"]=="exact":
                details.pop("candidate",None)
            return details
    details["charMode"] = "line"
    hints = latin_hints(details["text"],observed,line)
    if hints:
        details["latinHints"] = hints
    return details


def resolve_transcript(line, text, confidence, observed, tight):
    candidate = "".join(char for char,_,_ in observed)
    if not candidate or normalized(candidate)==normalized(text):
        return text,observed
    verified = align_characters(candidate,observed,line["vertical"])
    glyphs = [(box,score) for char,box,score in observed if lexical(char)]
    distinct = "".join(char for char,_,_ in tight)
    if not verified or verified[1]!=verified[2] or not glyphs:
        return text,observed
    axis = 1 if line["vertical"] else 0
    normalized_pixels = line["_raster"].shape[0 if axis else 1]
    start = min(box[axis] for box,_ in glyphs)
    end = max(box[axis]+box[axis+2] for box,_ in glyphs)
    coverage = (end-start)*normalized_pixels / max(1,line["_length"])
    scores = np.mean([score for _,score in glyphs])
    baseline = "".join(c for c in normalized(text) if lexical(c))
    alternative = "".join(c for c in normalized(candidate) if lexical(c))
    agreement = SequenceMatcher(a=baseline,b=alternative,autojunk=False).ratio()
    repeated = normalized(candidate)==normalized(distinct)
    clearly_more = len(alternative)>=max(3,len(baseline)*1.7) and scores>=.59 and coverage>=.56
    extra_tail = baseline.startswith(alternative) and len(baseline)-len(alternative)>=3 and coverage>=.46 and scores>=.62
    filled_lane = end*normalized_pixels >= (normalized_pixels+line["_length"])/2-line["_depth"]*.72
    full_prefix = extra_tail and len(alternative)>=4 and coverage>=.68 and filled_lane
    ruby_suffix = (normalized(text).startswith(normalized(candidate)) and
                   bool(re.search(r"[。!?]$",normalized(candidate))) and
                   bool(re.fullmatch(r"[ぁ-ゖァ-ヺ]{2,6}",normalized(text)[len(normalized(candidate)):])) and
                   coverage>=.48 and scores>=.56)
    verified_edit = repeated and coverage>=.60 and scores>=.71 and len(alternative)>=len(baseline) and agreement>=.72
    recovered_letters = (repeated and 0 < len(alternative)-len(baseline) <= 3 and
                         coverage>=.58 and scores>=.66 and
                         sum(match.size for match in SequenceMatcher(a=baseline,b=alternative,autojunk=False).get_matching_blocks())==len(baseline))
    interior_edit = (len(alternative)==len(baseline) and len(alternative)>=5 and agreement>=.76 and
                     coverage>=.67 and scores>=.81)
    overread = len(alternative)>=4 and len(baseline)>=len(alternative)*1.55 and coverage>=.72 and scores>=.63
    undecorated=lambda value: "".join(c for c in unicodedata.normalize("NFD",value) if not unicodedata.combining(c))
    if len(alternative)==len(baseline) and undecorated(alternative)==undecorated(baseline) and not repeated:
        return text,observed
    if recovered_letters or (repeated and (clearly_more or verified_edit or full_prefix and scores>=.79)) or (
            (clearly_more and confidence<.79) or ruby_suffix or interior_edit or overread and repeated):
        suffix=re.search(r"[。!?！？]+$",text)
        if suffix and not extra_tail and not overread and not re.search(r"[。!?！？]+$",candidate):
            candidate+=suffix[0]
        return candidate,observed
    return text,observed

def attach_bubbles(gray, regions):
    height, width = gray.shape
    ratio = min(1, 880 / max(height, width))
    light = cv2.resize(gray, (round(width*ratio), round(height*ratio)), interpolation=cv2.INTER_AREA)
    kernel = np.ones((3,3), np.uint8)
    for tone, mask in ((1,light>224),(-1,light<55)):
        # Interior labels are useful only for bounded components. A connected
        # page gutter would otherwise tie neighboring bubbles together.
        surface = cv2.morphologyEx(np.uint8(mask), cv2.MORPH_OPEN, kernel)
        _, labels, stats, _ = cv2.connectedComponentsWithStats(surface)
        rows, cols = labels.shape
        for line in regions:
            if line.get("bubble"):
                continue
            x,y,w,h = line["fit"]
            angle = math.radians(line["angle"])
            cx,cy = line["x"]*cols,line["y"]*rows
            dx,dy = (x+w/2-.5)*line["w"]*cols,(y+h/2-.5)*line["h"]*rows
            px,py = cx+dx*math.cos(angle)-dy*math.sin(angle),cy+dx*math.sin(angle)+dy*math.cos(angle)
            rx = max(3, round(w*line["w"]*cols*.57))
            ry = max(3, round(h*line["h"]*rows*.57))
            samples = labels[max(0,round(py)-ry):min(rows,round(py)+ry),
                             max(0,round(px)-rx):min(cols,round(px)+rx)]
            ids = samples[samples>0]
            if not ids.size:
                continue
            candidates, counts = np.unique(ids, return_counts=True)
            label = candidates[np.argmax(counts)]
            bx,by,bw,bh,area = stats[label]
            if counts.max()>=samples.size*.15 and bx>0 and by>0 and bx+bw<cols and by+bh<rows and 170<area<rows*cols*.15:
                line["bubble"] = int(label)*tone
                line["bubbleBounds"] = [float(bx/cols),float(by/rows),float(bw/cols),float(bh/rows)]


def adopt_charspot_text(reader, line, observed):
    text = "".join(char for char,_,_ in observed)
    if not 2<=len(text)<=70 or not re.search(r"[\u3040-\u30ff\u3400-\u9fff]",text):
        return None
    aligned = align_characters(text,observed,line["vertical"])
    if not aligned or aligned[1]!=aligned[2] or np.mean([score for char,_,score in observed if lexical(char)])<.76:
        return None
    other = "".join(char for char,_,_ in character_crop(reader,line,True))
    if normalized(text)!=normalized(other):
        return None
    return text


def merge_lines(candidates):
    lines = []
    for box in sorted(candidates, key=lambda line: max(line[2:4]), reverse=True):
        for index, old in enumerate(lines):
            x, y, w, h, angle, vertical = old
            nx, ny, nw, nh, tilt, direction = box
            if vertical != direction or abs(angle - tilt) > 9:
                continue
            line_angle = math.radians(angle + (90 if vertical else 0))
            cos, sin = math.cos(line_angle), math.sin(line_angle)
            slip = (nx - x)*cos + (ny - y)*sin
            distance = (ny - y)*cos - (nx - x)*sin
            length, depth = (h, w) if vertical else (w, h)
            new_length, new_depth = (nh, nw) if vertical else (nw, nh)
            if abs(distance) > min(depth, new_depth)*.48 or abs(slip) > (length + new_length)/2 + depth*.45:
                continue
            start, end = min(-length/2, slip-new_length/2), max(length/2, slip+new_length/2)
            middle = (start + end)/2
            cross = max(depth, new_depth + 2*abs(distance))
            merged = (cross, end-start) if vertical else (end-start, cross)
            lines[index] = (x + cos*middle, y + sin*middle, *merged, angle, vertical)
            break
        else:
            lines.append(box)
    return sorted(lines, key=lambda box: (box[1], -box[0]))


def detect(detector, gray):
    height, width = gray.shape
    ratio = 1024 / max(height, width)
    w, h = round(width * ratio), round(height * ratio)
    image = np.full((1024, 1024), 114, np.uint8)
    image[:h, :w] = cv2.resize(gray, (w, h), interpolation=cv2.INTER_AREA)
    pixels = np.repeat(image[None, None], 3, axis=1).astype(np.float32) / 255
    ink, lines = detector.run(["seg", "det"], {"images": pixels})
    ink = cv2.resize(ink[0, 0, :h, :w], (width, height))
    probability = lines[0, 0, :h, :w]
    def boxes(threshold):
        contours, _ = cv2.findContours(np.uint8(probability > threshold), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        results = []
        for contour in contours:
            (x,y), (a,b), angle = cv2.minAreaRect(contour)
            if min(a,b)<4 or a*b<65:
                continue
            mask = np.zeros(probability.shape,np.uint8)
            cv2.drawContours(mask,[contour],0,1,cv2.FILLED)
            if cv2.mean(probability,mask=mask)[0]<.48:
                continue
            heading = (angle+(90 if b>a else 0)+90)%180-90
            vertical = abs(heading)>45
            angle = heading-math.copysign(90,heading) if vertical else heading
            if vertical==(a>=b):
                a,b=b,a
            results.append((x/ratio,y/ratio,a/ratio,b/ratio,angle,vertical))
        return results
    primary, tighter = boxes(.32), boxes(.58)
    candidates = []
    for x,y,w,h,angle,vertical in primary:
        cross, length = (w,h) if vertical else (h,w)
        # At a higher threshold, two corroborated tracks can emerge from a
        # connected heatmap blob. Retain both columns before recognition.
        tracks = [p for p in tighter if p[5]==vertical and abs(angle-p[4])<13
                  and abs(p[0]-x)<w*.52 and abs(p[1]-y)<h*.52
                  and (p[3] if vertical else p[2])>=length*.43
                  and (p[2] if vertical else p[3])<=cross*.72]
        axis = 0 if vertical else 1
        if len(tracks)>=2 and max(p[axis] for p in tracks)-min(p[axis] for p in tracks)>=cross*.30:
            candidates.extend(tracks)
        else:
            candidates.append((x,y,w,h,angle,vertical))
    return ink, merge_lines(candidates)[:160]


def detect_page(detector, gray):
    ink, direct = detect(detector, gray)
    dark_ink, reverse = detect(detector, 255 - gray)
    height, width = gray.shape

    def dark(box):
        x, y, w, h, _, _ = box
        rx, ry = max(6, int(w*.93)), max(6, int(h*.48))
        sample = gray[max(0, int(y)-ry):min(height, int(y)+ry), max(0, int(x)-rx):min(width, int(x)+rx)]
        return sample.size and (sample < 70).mean() > .51

    def same_line(a, b):
        x, y, w, h, angle, vertical = a
        nx, ny, nw, nh, tilt, direction = b
        return (vertical == direction and abs(angle-tilt) < 12 and abs(x-nx) < max(w, nw)*.29 and
                abs(y-ny) < max(h, nh)*.29 and min(w*h, nw*nh) > max(w*h, nw*nh)*.60)

    enhanced = [(box, dark_ink) for box in reverse if dark(box)]
    both = np.maximum(ink, dark_ink)
    for box in direct:
        if not any(same_line(box, candidate) for candidate, _ in enhanced):
            enhanced.append((box, both if dark(box) else ink))
    return sorted(enhanced, key=lambda item: (item[0][1], -item[0][0]))[:180]


def isolated_ink(crop, supported, bg, vertical, cross):
    # Small furigana and the next line sit outside the main line's axis.
    if 35 < bg < 220:
        return None
    delta = np.abs(crop.astype(np.int16) - bg)
    _, labels, stats, centers = cv2.connectedComponentsWithStats(np.uint8(delta > 32))
    h, w = crop.shape
    center = (w if vertical else h) / 2
    ink = np.zeros(crop.shape, np.uint8)
    for index, stat in enumerate(stats[1:], 1):
        x, y, cw, ch, pixels = stat
        size = cw if vertical else ch
        coordinate = centers[index][0 if vertical else 1]
        if pixels < 4 or size > cross * 1.65 or abs(coordinate - center) > cross * .62:
            continue
        component = labels[y:y+ch, x:x+cw] == index
        if supported[y:y+ch, x:x+cw][component].mean() < .7:
            continue
        ink[y:y+ch, x:x+cw][component] = 1
    points = cv2.findNonZero(ink)
    if points is None or ink.mean() < .014:
        return None
    floor = cv2.dilate(ink, np.ones((7, 7), np.uint8)) > 0
    cross_axis = np.arange(w)[None, :] if vertical else np.arange(h)[:, None]
    main_strokes = supported & (delta > 32) & (np.abs(cross_axis - center) < cross * .59)
    if (main_strokes & ~floor).sum() > main_strokes.sum() * .025:
        return None
    rim = (cv2.dilate(ink, np.ones((11, 11), np.uint8)) > 0) & ~floor
    if not rim.any() or (delta[rim] < 28).mean() < .91:
        return None
    return points, floor


def line_crop(gray, ink, box):
    x, y, w, h, angle, vertical = box
    a = round(w * (2.55 if vertical else 1.20) + (54 if vertical else 10))
    b = round(h * (1.20 if vertical else 2.55) + (10 if vertical else 54))
    transform = cv2.getRotationMatrix2D((x, y), angle, 1)
    transform[:, 2] += (a / 2 - x, b / 2 - y)
    crop = cv2.warpAffine(gray, transform, (a, b), borderValue=255)
    mask = cv2.warpAffine(ink, transform, (a, b))
    edge = np.concatenate((crop[0], crop[-1], crop[:, 0], crop[:, -1])).astype(np.int16)
    bg = int(np.median(edge))
    margin = np.abs(edge - bg) < 16
    contrast = np.abs(crop.astype(np.int16) - bg)
    # A stroke outside the detector's generous mask can belong to the drawing.
    supported = cv2.dilate(np.uint8(mask > .14), np.ones((7, 7), np.uint8)) > 0
    flat = margin.mean() > .94 and ((contrast > 22) & ~supported).mean() < .005
    isolated = None if flat else isolated_ink(crop, supported, bg, vertical, w if vertical else h)
    points = isolated[0] if isolated else cv2.findNonZero(np.uint8(contrast > 30 if flat else mask > .28))
    if points is None:
        return None
    ix, iy, iw, ih = cv2.boundingRect(points)
    if min(iw, ih) < 4:
        return None
    image = 255 - crop if bg < 110 else crop
    if not flat:
        image = np.where(supported, image, 255).astype(np.uint8)
    source = Image.fromarray(image)
    return source, {
        "angle": round(angle, 2), "vertical": vertical,
        "x": x, "y": y, "w": a, "h": b,
        "fit": [ix / a, iy / b, iw / a, ih / b],
        "_raster": crop, "_image": source, "_support": supported, "_tone": bg, "_depth": w if vertical else h,
        "_length": h if vertical else w,
    }


def assign_lanes(crops):
    """Give neighboring baselines disjoint cross-axis intervals before either OCR pass."""
    for _,line in crops:
        vertical = line["vertical"]
        extent = line["_raster"].shape[1 if vertical else 0]
        depth,length = line["_depth"],line["_length"]
        middle = extent/2
        lo,hi = middle-depth*.80,middle+depth*.80
        angle = math.radians(line["angle"])
        for _,other in crops:
            if other is line or other["vertical"]!=vertical or abs(other["angle"]-line["angle"])>18:
                continue
            dx,dy = other["x"]-line["x"],other["y"]-line["y"]
            right = dx*math.cos(angle)+dy*math.sin(angle)
            down = dy*math.cos(angle)-dx*math.sin(angle)
            cross,along = (right,down) if vertical else (down,right)
            if abs(cross)<max(4,min(depth,other["_depth"])*.47) or abs(cross)>depth*2:
                continue
            if abs(along)>(length+other["_length"])*.44 or other["_depth"]<depth*.49:
                continue
            boundary = middle+cross/2
            if cross>0:
                hi=min(hi,boundary)
            else:
                lo=max(lo,boundary)
        line["_lane"] = (max(0,round(lo)),min(extent,round(hi)))


def fit_owned(line):
    """Use only the claimed lane for hit testing, even when a model cannot place a glyph."""
    vertical = line["vertical"]
    axis = 0 if vertical else 1
    extent = line["_raster"].shape[1 if vertical else 0]
    lo,hi = (value/extent for value in line["_lane"])
    start,end = line["fit"][axis],line["fit"][axis]+line["fit"][axis+2]
    if min(hi,end)-max(lo,start) < (hi-lo)*.24:
        start,end = lo,hi
    line["fit"][axis] = max(lo,start)
    line["fit"][axis+2] = min(hi,end)-line["fit"][axis]
    for index,box in enumerate(line.get("charBoxes",[])):
        if box is None:
            continue
        center=box[axis]+box[axis+2]/2
        if not lo<=center<=hi:
            line["charBoxes"][index]=None
            line["charMode"]="partial"
            continue
        edge=min(hi,box[axis]+box[axis+2])
        box[axis]=max(lo,box[axis])
        box[axis+2]=edge-box[axis]


def remove_duplicates(regions, width, height):
    def footprint(line):
        x,y,w,h=line["fit"]
        dx,dy=(x+w/2-.5)*line["w"]*width,(y+h/2-.5)*line["h"]*height
        angle=math.radians(line["angle"])
        center=(line["x"]*width+dx*math.cos(angle)-dy*math.sin(angle),
                line["y"]*height+dx*math.sin(angle)+dy*math.cos(angle))
        return (center,(w*line["w"]*width,h*line["h"]*height),line["angle"])
    def rank(line):
        return (sum(box is not None for box in line.get("charBoxes",[])) / max(1,len(line["text"])),
                line.get("_recognition",0))
    selected=[]
    for line in sorted(regions,key=rank,reverse=True):
        footprint_a=footprint(line)
        for other,footprint_b in selected:
            same_direction=line["vertical"]==other["vertical"]
            same_text=normalized(line["text"])==normalized(other["text"])
            if not same_direction and not same_text:
                continue
            (x,y),(w,h),_=footprint_a
            (nx,ny),(nw,nh),_=footprint_b
            if abs(nx-x)>(w+nw)*.56 or abs(ny-y)>(h+nh)*.56:
                continue
            area=min(w*h,nw*nh)
            overlap,polygon=cv2.rotatedRectangleIntersection(footprint_a,footprint_b)
            if area and overlap and (overlap==cv2.INTERSECT_FULL or cv2.contourArea(polygon)>area*.75):
                break
        else:
            selected.append((line,footprint_a))
    return [line for line,_ in selected]


def exclude_neighbor_ruby(regions):
    for line in regions:
        candidate = normalized(line.get("candidate","")).rstrip(":：")
        text = normalized(line["text"])
        split = re.fullmatch(r"(.+?[、。!?])([ぁ-ゖァ-ヺ]{2,6})",text)
        if not split or candidate!=split[1] or not line.get("bubble"):
            continue
        for other in regions:
            dx,dy = line["x"]-other["x"],other["y"]-line["y"]
            if (other is not line and other.get("bubble")==line["bubble"] and other["vertical"] and
                    0<dx<max(.028,other.get("font",0)*8) and abs(dy)<other["h"]*.57 and
                    re.match(r"[\u3400-\u9fff]",other["text"])):
                line["text"] = line["text"][:len(split[1])]
                for field in ("candidate","charBoxes","cells"):
                    line.pop(field,None)
                line["charMode"]="line"
                break


def trailing_dots(image, line):
    """Separate printed ellipses before the recognizer predicts extra words."""
    pixels = np.asarray(image)
    if not line["vertical"]:
        pixels = pixels.T
    depth = line["_depth"]
    if depth < 7:
        return None
    dark = pixels < 112
    for hollow in (False, True):
        _, labels, stats, centers = cv2.connectedComponentsWithStats(np.uint8(~dark if hollow else dark))
        dots = []
        for i, (x, y, w, h, size) in enumerate(stats[1:], 1):
            if (w >= 2 and h >= 2 and .62 < w/h < 1.58 and size > w*h*.52 and
                    max(w, h) < max(5, depth*.43) and abs(centers[i][0]-pixels.shape[1]/2) < depth*.70):
                dots.append((centers[i][1], centers[i][0], y, y+h))
        dots.sort()
        if len(dots) < 3 or dots[-1][0] < pixels.shape[0]*.63:
            continue
        chain = [dots[-1]]
        for dot in reversed(dots[:-1]):
            gap = chain[-1][0]-dot[0]
            if not depth*.12 < gap < depth*.64 or abs(chain[-1][1]-dot[1]) > depth*.23:
                break
            chain.append(dot)
        if len(chain) < 3:
            continue
        start, end = chain[-1][2], chain[0][3]
        prefix = np.copy(pixels[:max(0, start-2)])
        if hollow and prefix.size:
            genuine = np.zeros_like(prefix, dtype=bool)
            for i, (x, y, w, h, _) in enumerate(stats[1:], 1):
                if x > 0 and y > 0 and x+w < pixels.shape[1] and y+h < start:
                    genuine |= labels[:prefix.shape[0]] == i
            if genuine.any():
                prefix = np.where(genuine, 0, 255).astype(np.uint8)
        if not prefix.size or (prefix < 120).mean() < .024:
            prefix = None
        elif not line["vertical"]:
            prefix = prefix.T
        return (Image.fromarray(prefix) if prefix is not None else None, start, end, len(chain))
    return None


def text_units(text):
    return re.findall(r"[！？]{2}|.", text)


def standalone_dots(page, regions, vertical):
    image = page if vertical else page.T
    height, width = image.shape
    _, _, stats, centers = cv2.connectedComponentsWithStats(np.uint8(image < 115))
    columns = {}
    for i, (x, y, w, h, size) in enumerate(stats[1:], 1):
        if 2 <= w <= 13 and 2 <= h <= 13 and .65 < w/h < 1.55 and size >= w*h*.55:
            cx, cy = centers[i]
            columns.setdefault(round(cx/3), []).append((cx,cy,x,y,w,h))
    output, used = [], set()
    for band, dots in columns.items():
        positions = sorted(dots+columns.get(band-1,[])+columns.get(band+1,[]), key=lambda dot:dot[1])
        for index, first in enumerate(positions):
            x,y,_,_,w,h = first
            if (x,y) in used:
                continue
            chain = [first]
            for dot in positions[index+1:]:
                gap = dot[1]-chain[-1][1]
                if gap > max(w,h)*3.5:
                    break
                if abs(dot[0]-x) <= max(1.6,w*.35) and max(w,h)*1.15 < gap and .6 < dot[4]/w < 1.6:
                    chain.append(dot)
            if len(chain) < 3:
                continue
            spacing = np.diff([dot[1] for dot in chain])
            if spacing.std() > spacing.mean()*.18:
                continue
            l = max(0, min(dot[2] for dot in chain)-3)
            r = min(width, max(dot[2]+dot[4] for dot in chain)+3)
            t = max(0, chain[0][3]-3)
            b = min(height, chain[-1][3]+chain[-1][5]+3)
            bulk = image[t:b,l:r]
            halo = image[max(0,t-7):min(height,b+7),max(0,l-7):min(width,r+7)]
            if (bulk > 225).mean() < .66 or (halo > 225).mean() < .83:
                continue
            cx, cy = (l+r)/(2*width), (t+b)/(2*height)
            rx, ry = (cx,cy) if vertical else (cy,cx)
            if any(abs(line["x"]-rx) < line["w"]*.52 and abs(line["y"]-ry) < line["h"]*.52 for line in regions):
                continue
            used.update((dot[0],dot[1]) for dot in chain)
            fw,fh = (r-l)/width,(b-t)/height
            output.append({"x":rx, "y":ry, "w":fw if vertical else fh, "h":fh if vertical else fw,
                           "angle":0, "vertical":vertical,
                           "text":"…"*max(1,round(len(chain)/3))})
    return output


def repetition_crop(image, line):
    pixels = np.asarray(image)
    if not line["vertical"]:
        pixels = pixels.T
    depth = line["_depth"]
    if pixels.shape[0] < depth*9:
        return None
    margin = round(depth*.80)
    center = pixels.shape[1]//2
    cut = pixels[:, max(0,center-margin):center+margin]
    ink = cut < 108
    activity = np.flatnonzero(ink.sum(axis=1) >= 2)
    if not len(activity) or activity[-1]-activity[0] < depth*7:
        return None
    start, end = activity[0], activity[-1]+1
    ink = ink[start:end]
    best = (.64, 0)
    for gap in range(max(6, round(depth*.85)), min(round(depth*3.0), len(ink)//7)+1):
        a, b = ink[gap:], ink[:-gap]
        area = (a | b).sum()
        score = (a & b).sum()/area if area else 0
        if score > best[0]+.025:
            best = (score, gap)
    gap = best[1]
    if not gap:
        return None
    sample = cut[start:min(end, start+gap*3)]
    return Image.fromarray(sample if line["vertical"] else sample.T), round(len(ink)/gap)


def line_layout(line, text):
    vertical = line["vertical"]
    crop = line["_raster"] if vertical else line["_raster"].T
    depth = line["_depth"]
    bg = line["_tone"]
    support = line["_support"] if vertical else line["_support"].T
    length, width = crop.shape
    center = width / 2
    columns = np.arange(width)[None, :]
    delta = bg - crop.astype(np.int16) if bg >= 110 else crop.astype(np.int16) - bg
    contrast = delta > 34
    # First locate the font's actual axis. Narrow detector boxes often exclude
    # the edges of the bold glyphs and assume the ruby belongs to the main line.
    profile = (contrast & support).sum(axis=0)
    near = np.abs(columns[0] - center) <= depth*.60
    peak = int(np.argmax(profile * near))
    if profile[peak] >= 3:
        center = (center + peak) / 2
    lane = abs(columns - center) < max(5, depth*1.18)
    _, component_ids, component_stats, component_centers = cv2.connectedComponentsWithStats(np.uint8(contrast))
    core = np.zeros_like(contrast)
    for i, (lx, ly, lw, lh, size) in enumerate(component_stats[1:], 1):
        if size < 3 or lw > depth*2.65 or abs(component_centers[i][0] - center) > depth*.74:
            continue
        core[ly:ly+lh,lx:lx+lw] |= (component_ids[ly:ly+lh,lx:lx+lw] == i)
    core &= lane
    if re.search(r"[！？]{2}$", text):
        tail = center + depth*1.51
        start = max(0, round(length*.64))
        for i, (lx, ly, lw, lh, size) in enumerate(component_stats[1:], 1):
            cx, cy = component_centers[i]
            if cy >= start and abs(cx-center) < tail-center and lw <= depth*1.65 and lh <= depth*2.4:
                core[ly:ly+lh,lx:lx+lw] |= (component_ids[ly:ly+lh,lx:lx+lw] == i)
    points = cv2.findNonZero(np.uint8(core))
    if points is None:
        return False
    x, y, w, h = cv2.boundingRect(points)
    if not w or h < 4:
        return False
    if h < line["_length"]*.48:
        return False
    if not vertical:
        line["fit"] = [y/length, x/width, h/length, w/width]
    else:
        line["fit"] = [x/width, y/length, w/width, h/length]
    if h < line["_length"]*.79:
        # A clipped center mask still locates the column's axis. Keep the
        # detector's original longitudinal extent to include the first and last glyphs.
        line["fit"][(1 if vertical else 0)] = max(0,(length-line["_length"])/(2*length)-.025)
        line["fit"][(3 if vertical else 2)] = min(.95,line["_length"]/length+.05)
        return True
    units = text_units(text)
    projection = core.sum(axis=1)
    boundaries = np.linspace(y, y+h, len(units)+1)
    if len(units) > 1:
        pitch = h/len(units)
        if line.get("_dots"):
            start, end, count = line["_dots"]
            suffix = len(text)-len(text.rstrip("…"))
            if 0 < suffix < len(units) and start > y:
                boundaries = np.r_[np.linspace(y, start, len(units)-suffix+1), np.linspace(start, end, suffix+1)[1:]]
        for i in range(1, len(units)):
            around = round(boundaries[i])
            options = np.arange(max(1, round(around-pitch*.27)), min(length-1, round(around+pitch*.27))+1)
            if len(options):
                cost = projection[options]*1.7 + np.abs(options-around)*max(.50, w/pitch*.65)
                boundaries[i] = options[np.argmin(cost)]
    line["cells"] = [round((p-y)/h, 4) for p in boundaries]
    if len(units) >= 6 and max((units.count(unit) for unit in set(units) if unit.isalnum()), default=0) >= len(units)*.75:
        return False
    if not (bg > 212 or bg < 45):
        return False
    ink = np.uint8(core)
    floor = cv2.dilate(ink, np.ones((5, 5), np.uint8)) > 0
    ring = (cv2.dilate(ink, np.ones((11, 11), np.uint8)) > 0) & ~floor
    if not ring.any() or (delta[ring] < 26).mean() < .89 or (delta[~lane.repeat(length,axis=0)] < 31).mean() < .58:
        return False
    if vertical and not line.get("_dots") and 4 <= len(units) <= 18 and len(units)*w > h*1.09:
        grayscale = crop if bg >= 110 else 255-crop
        clipped = np.where(floor, grayscale, 255)[y:y+h,x:x+w]
        line["_retry"] = Image.fromarray(np.pad(clipped, 5, constant_values=255))
    return True


def read_lines(reader, crops):
    for start in range(0, len(crops), 8):
        batch = crops[start:start + 8]
        for (_, line), (text, confidence) in zip(batch, reader.read([image for image, _ in batch])):
            yield line, text, confidence


def recognize_crops(reader, crops):
    prepared = []
    pure_punctuation = {}
    for index, (image, line) in enumerate(crops):
        w, h = image.size
        lo,hi = 22,(w if line["vertical"] else h)-22
        if line["vertical"]:
            image = image.crop((lo,0,hi,h))
        else:
            image = image.crop((0,lo,w,hi))
        raw = line["_raster"]
        repeated = repetition_crop(Image.fromarray(raw if line["_tone"] >= 110 else 255-raw), line)
        if repeated:
            image, line["_repeat"] = repeated
        suffix = None if repeated else trailing_dots(image, line)
        if suffix:
            prefix, start, end, count = suffix
            line["_dots"] = (start, end, count)
            if prefix is None:
                pure_punctuation[index] = (line, "…" * max(1, round(count/3)), .97)
                continue
            image = prefix
        prepared.append((image, line))
    results = iter(read_lines(reader, prepared))
    for index in range(len(crops)):
        if index in pure_punctuation:
            yield pure_punctuation[index]
            continue
        line, text, confidence = next(results)
        text = re.sub(r"[.．・]{3,}", lambda run: "…" * max(1, round(len(run[0])/3)), text)
        if line.get("_repeat"):
            kana = re.findall(r"[ぁ-ゖァ-ヺ]", text)
            if kana:
                character = max(dict.fromkeys(kana), key=kana.count)
                if kana.count(character) >= len(kana)*.67:
                    text = character*line["_repeat"]
        if line.get("_dots"):
            text = text.rstrip(".．・…") + "…" * max(1, round(line["_dots"][2]/3))
        yield line, text, confidence


def verify_conflicts(reader, character_reader, readings):
    if not character_reader:
        return {}
    resolved, pending = {}, []
    for index,(line,text,confidence) in enumerate(readings):
        if not any(c.isalnum() for c in text):
            continue
        try:
            detail = match_characters(character_reader,line,text,confidence)
        except Exception:
            continue
        resolved[index] = detail
        has_terminal=bool(re.search(r"[。!?！？]$",text)) and 3<=sum(lexical(char) for char in text)<=9
        if (detail.get("candidate") or has_terminal) and len(pending)<32:
            image = line["_image"]
            lo,hi=line["_lane"]
            rect=(lo,0,hi,image.height) if line["vertical"] else (0,lo,image.width,hi)
            pending.append((image.crop(rect),{"index":index}))
    for meta,narrowed_text,score in read_lines(reader,pending):
        index=meta["index"]
        line,text,confidence=readings[index]
        detail=resolved[index]
        candidate=detail.get("candidate","")
        strip=lambda value: "".join(c for c in normalized(value) if lexical(c))
        alternative, original, retry = strip(candidate),strip(text),strip(narrowed_text)
        if len(retry)<2:
            continue
        if not alternative:
            punctuation=re.search(r"[。!?！？]+$",text)
            if punctuation and retry.startswith(original) and 1<=len(retry)-len(original)<=2 and score>=max(.63,confidence-.16):
                narrowed_text=narrowed_text.rstrip("。!?！？")+punctuation[0]
                try:
                    resolved[index]=match_characters(character_reader,line,narrowed_text,score)
                except Exception:
                    continue
            continue
        overlap=SequenceMatcher(a=alternative,b=retry,autojunk=False).ratio()
        primary=SequenceMatcher(a=original,b=alternative,autojunk=False).ratio()
        # A shorter recognizer result on its own can be a dropout. Two reads of
        # the claimed lane must agree before changing the transcript.
        stable_extension = original in retry and len(retry)>len(original)
        confirmed = overlap>=.88 and (overlap>primary+.10 or stable_extension)
        if confirmed and score>=max(.47,confidence-.24):
            try:
                resolved[index]=match_characters(character_reader,line,narrowed_text,score)
            except Exception:
                continue
    return resolved


def extend_stylized_lines(gray, reader, character_reader, prepared, resolved):
    if not character_reader:
        return
    height,width=gray.shape
    attempts=[]
    for index,(line,text,confidence,_,_) in enumerate(prepared):
        detail=resolved.get(index,{})
        if not line["vertical"] or not 2<=abs(line["angle"])<=30 or not detail.get("candidate") or not 2<=len(text)<=6:
            continue
        if not 1.25<line["_length"]/line["_depth"]<4.5 or text.endswith(("。","！","？")):
            continue
        depth,length=line["_depth"],line["_length"]
        angle=math.radians(line["angle"])
        addition=depth*9
        span,cross=round(length+addition),max(6,round(depth*3.0))
        x,y=line["x"]-math.sin(angle)*addition/2,line["y"]+math.cos(angle)*addition/2
        if y+span/2>=height or x-cross/2<0 or x+cross/2>=width:
            continue
        matrix=cv2.getRotationMatrix2D((x,y),line["angle"],1)
        matrix[:,2]+=(cross/2-x,span/2-y)
        crop=cv2.warpAffine(gray,matrix,(cross,span),borderValue=255)
        foreground=255-crop if line["_tone"]<110 else crop
        layout={**line,"x":x,"y":y,"w":cross,"h":span,"fit":[0,0,1,1],"_raster":crop,"_lane":(0,cross),
                "_length":span,"anchor":[line["x"]/width,line["y"]/height,line["w"]/width,line["h"]/height]}
        attempts.append((Image.fromarray(foreground),{"index":index,"layout":layout}))
        if len(attempts)>=8:
            break
    for meta,text,confidence in read_lines(reader,attempts):
        index,layout=meta["index"],meta["layout"]
        original=prepared[index][1]
        if confidence<.52 or not normalized(text).startswith(normalized(original)[:2]) or len(text)<len(original)+3:
            continue
        try:
            verified=match_characters(character_reader,layout,text,confidence)
        except Exception:
            continue
        positions=[box for box in verified.get("charBoxes",[]) if box]
        if len(positions)<len(text)*.60 or max(box[1]+box[3] for box in positions)<.64:
            continue
        layout["fit"]=[min(box[0] for box in positions),min(box[1] for box in positions),0,0]
        layout["fit"][2]=max(box[0]+box[2] for box in positions)-layout["fit"][0]
        layout["fit"][3]=max(box[1]+box[3] for box in positions)-layout["fit"][1]
        layout.pop("cells",None)
        prepared[index]=(layout,text,confidence,layout["fit"],True)
        resolved[index]=verified


def verify_new_tail(reader, prepared, resolved):
    samples=[]
    for i,(line,text,_,_,_) in enumerate(prepared):
        detail=resolved.get(i,{})
        evolved=detail.get("text",text)
        if (not line["vertical"] or not re.search(r"[。!?！？]+$",text) or
                not 1<=sum(map(lexical,evolved))-sum(map(lexical,text))<=2):
            continue
        glyphs=[box for char,box in zip(text_units(evolved),detail.get("charBoxes",[])) if box and lexical(char)]
        if len(glyphs)<3:
            continue
        image=line["_image"]
        selected=glyphs[-2:]
        margin=max(2,round(line["_depth"]*.40))
        x=max(0,round(min(box[0] for box in selected)*image.width)-margin)
        y=max(0,round(min(box[1] for box in selected)*image.height)-margin)
        r=min(image.width,round(max(box[0]+box[2] for box in selected)*image.width)+margin)
        b=min(image.height,round(max(box[1]+box[3] for box in selected)*image.height)+margin)
        if r>x and b>y:
            samples.append((image.crop((x,y,r,b)),{"index":i}))
    for meta,retry,score in read_lines(reader,samples[:10]):
        detail=resolved[meta["index"]]
        found=re.search(r"[ぁ-ゖ]{2}(?=[。!?！？]*$)",retry)
        end=re.search(r"[ぁ-ゖ]{2}(?=[。!?！？]*$)",detail["text"])
        if not found or not end or score<.64:
            continue
        strip=lambda number: "".join(c for c in unicodedata.normalize("NFD",number) if not unicodedata.combining(c))
        if end[0][0]==found[0][0] and strip(end[0])==strip(found[0]):
            detail["text"]=detail["text"][:end.start()]+found[0]+detail["text"][end.end():]


def panel_dividers(gray):
    height, width = gray.shape
    ink = np.uint8(gray < 96)
    joined = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((1, max(3, round(width*.012))),np.uint8))
    strokes = cv2.morphologyEx(joined, cv2.MORPH_OPEN, np.ones((1,max(1,round(width*.56))),np.uint8))
    rules = np.flatnonzero(np.diff(np.r_[False,np.count_nonzero(strokes,axis=1)>=width*.55,False])).reshape(-1,2)
    return [(int(end),int(start)) for (_,end),(start,_) in zip(rules,rules[1:])
            if height*.004<=start-end<=height*.029 and np.mean(ink[end:start])<.030]


def split_at_dividers(box, dividers):
    x,y,w,h,angle,vertical = box
    if not vertical or abs(angle)>23:
        return [box]
    top,bottom = y-h/2,y+h/2
    cuts = [(a,b) for a,b in dividers if top<a and b<bottom]
    if not cuts:
        return [box]
    edges = [top,*(point for gutter in cuts for point in gutter),bottom]
    slope = math.tan(math.radians(angle))
    return [(x-(mid-y)*slope,mid,w,b-a,angle,True) for a,b in zip(edges[::2],edges[1::2])
            if b-a>=w*.78 and (mid:=(a+b)/2)]


def document_layout(gray):
    """Find regularly spaced columns and page-wide spacing between stacked sections."""
    height, width = gray.shape
    border = max(1, round(width * .038))
    background = np.median(gray[:, np.r_[:border, width-border:width]])
    ink = gray < 135 if background >= 135 else gray > 120
    dense = False
    for start, end in ((.09, .45), (.34, .72), (.56, .90), (.12, .89)):
        band = ink[round(height*start):round(height*end), border:-border]
        if not .025 <= np.mean(band) <= .35:
            continue
        profile = np.mean(band, axis=0)
        threshold = max(.035, np.quantile(profile, .92)*.21)
        active = np.flatnonzero(np.diff(np.r_[False, profile >= threshold, False])).reshape(-1, 2)
        rails = [(left+right)/2 for left, right in active if width*.009 <= right-left <= width*.058
                 and np.mean(profile[left:right]) >= threshold*1.7]
        for i in range(len(rails)-4):
            pitch = np.diff(rails[i:i+5])
            spacing = np.median(pitch)
            if width*.018 <= spacing <= width*.105 and np.all(np.abs(pitch-spacing) < spacing*.26):
                dense = True
                break
        if dense:
            break
    if not dense:
        return None
    if panel_dividers(gray):
        return None

    blank = np.mean(ink[:, border:-border], axis=1) < .008
    gaps = np.flatnonzero(np.diff(np.r_[False, blank, False])).reshape(-1, 2)
    breaks = [(int(top)+int(bottom))//2 for top, bottom in gaps if bottom-top >= height*.024
              and top>=height*.26 and bottom<=height*.74]
    boundaries = [0, *breaks, height]
    bands = [[top, bottom] for top, bottom in zip(boundaries, boundaries[1:]) if bottom-top>=height*.20]
    if len(bands) <= 1:
        bands = [[0, height]]
    output = {"document": [width, height], "bands": bands}
    if background < 135:
        with BytesIO() as buffer:
            Image.fromarray(255-gray).save(buffer, format="JPEG", quality=94)
            output["normalized"] = base64.b64encode(buffer.getvalue()).decode("ascii")
    return output


def page_image(data):
    with Image.open(BytesIO(base64.b64decode(data))) as page:
        if page.format != "JPEG" or max(page.size) > 2400:
            raise ValueError("invalid page")
        return np.asarray(page.convert("L"))


def selection_image(gray, request):
    height,width=gray.shape
    if request.get("quad"):
        points=np.array(request["quad"],np.float32)*np.array([width-1,height-1],np.float32)
        tl,tr,br,bl=points
        w=max(3,round(max(np.linalg.norm(tr-tl),np.linalg.norm(br-bl))))
        h=max(3,round(max(np.linalg.norm(bl-tl),np.linalg.norm(br-tr))))
        target=np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]])
        clip=cv2.warpPerspective(gray,cv2.getPerspectiveTransform(points,target),(w,h))
    else:
        x,y,w,h=request["rect"]
        clip=gray[int(y*height):math.ceil((y+h)*height),int(x*width):math.ceil((x+w)*width)]
    tone=int(np.median(np.r_[clip[0],clip[-1],clip[:,0],clip[:,-1]]))
    angle=request["angle"]
    if abs(angle)>2:
        ch,cw=clip.shape
        transform=cv2.getRotationMatrix2D((cw/2,ch/2),angle,1)
        clip=cv2.warpAffine(clip,transform,(cw,ch),borderValue=tone)
    return Image.fromarray(np.pad(255-clip if tone<120 else clip,8,constant_values=255))


def recognize_selection(gray, request, reader, character_reader):
    image=selection_image(gray,request)
    result=next(read_lines(reader,[(image,None)]),None)
    text=result[1] if result and result[2]>=.39 and any(lexical(c) for c in result[1]) else ""
    output={"selectionText":text}
    if not text or not character_reader:
        return output
    raw=np.asarray(image)[8:-8,8:-8]
    h,w=raw.shape
    observed=[]
    for char,box,score in character_reader.read(raw):
        x0,y0,x1,y1=np.clip(box,0,[w,h,w,h])
        if char and x1>x0 and y1>y0:
            observed.append((char,[float(x0/w),float(y0/h),float((x1-x0)/w),float((y1-y0)/h)],score))
    order=1 if request.get("vertical") else 0
    observed.sort(key=lambda item:item[1][order]+item[1][order+2]/2)
    aligned=align_characters(text,observed,bool(order))
    if aligned and aligned[1]:
        output["charBoxes"]=[box for glyph,box in zip(text_units(text),aligned[0]) for _ in glyph]
    return output


def trim_unsupported_mark(line, text):
    boxes=line.get("charBoxes")
    if not (line["vertical"] and re.search(r"ー[!！?？]$",text) and boxes and boxes[-1] is None and boxes[-2]):
        return text
    _,y,_,h=boxes[-2]
    fx,fy,fw,fh=line["fit"]
    if (fy+fh-y-h)*line["_image"].height>line["_depth"]*.20:
        return text
    boxes.pop()
    return text[:-1]


def document_details(gray, request):
    height, width = gray.shape

    def crop(box):
        x0, y0, x1, y1 = box
        image = gray[max(0, y0):min(height, y1), max(0, x0):min(width, x1)]
        if image.size and np.median(image) < 120:
            return 255-image
        return image

    markers = []
    for box in request["markers"]:
        image = crop(box)
        diamond = False
        if image.size:
            contours, _ = cv2.findContours(np.uint8(image < 128), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            for contour in contours:
                x, y, w, h = cv2.boundingRect(contour)
                if not (.45*image.shape[0] <= h <= image.shape[0] and .79 <= w/h <= 1.25 and
                        .39 <= cv2.contourArea(contour)/(w*h) <= .65):
                    continue
                corners = cv2.approxPolyDP(contour, .075*cv2.arcLength(contour, True), True).reshape(-1, 2)
                if len(corners) == 4 and all(.15 < (cx-x)/w < .85 or .15 < (cy-y)/h < .85 for cx, cy in corners):
                    diamond = True
                    break
        markers.append(diamond)

    latin = []
    for box in request["latin"]:
        image = crop(box)
        if not image.size:
            latin.append(None)
            continue
        rotated = Image.fromarray(image).transpose(Image.Transpose.ROTATE_90)
        with BytesIO() as buffer:
            ImageOps.expand(rotated.resize((rotated.width*3, rotated.height*3), Image.Resampling.BICUBIC),
                            border=10, fill=255).save(buffer, format="PNG")
            latin.append(base64.b64encode(buffer.getvalue()).decode("ascii"))
    return {"details": {"markers": markers, "latin": latin}}


def recognize(detector, reader, gray, character_reader=None):
    height, width = gray.shape
    dividers = panel_dividers(gray)
    lines = [(box,ink,crop) for raw,ink in detect_page(detector,gray) for box in split_at_dividers(raw,dividers)
             if (crop:=line_crop(gray,ink,box))]
    assign_lanes([crop for _,_,crop in lines])
    readings = list(recognize_crops(reader, [crop for _, _, crop in lines]))
    alternate = []
    for index, (box, ink, _) in enumerate(lines):
        x, y, w, h, angle, vertical = box
        if abs(angle) < 24 or (abs(angle) < 31 and readings[index][2] > .68):
            continue
        candidate = line_crop(gray, ink, (x, y, h, w, angle + (90 if angle < 0 else -90), not vertical))
        if candidate:
            assign_lanes([candidate])
            alternate.append((index, candidate))
    alternate = alternate[:16]
    for (index, _), result in zip(alternate, recognize_crops(reader, [crop for _, crop in alternate])):
        if result[2] > readings[index][2] + .07:
            readings[index] = result
    prepared, retry = [], []
    for line, text, confidence in readings:
        if character_reader and (not any(lexical(char) for char in text) or confidence < .55):
            try:
                alternate_text = adopt_charspot_text(character_reader,line,character_crop(character_reader,line))
            except Exception:
                alternate_text = None
            if alternate_text:
                text, confidence = alternate_text, .70
        if not text or len(text) > 90 or confidence < .40:
            continue
        base_fit = line["fit"]
        fitted = line_layout(line, text)
        if line.get("_retry"):
            retry.append((line["_retry"], {"index": len(prepared)}))
        prepared.append((line, text, confidence, base_fit, fitted))
    for meta, clean, score in read_lines(reader, retry[:16]):
        index = meta["index"]
        line, text, confidence, base_fit, fitted = prepared[index]
        omitted = text[len(clean):] if text.startswith(clean) else ""
        if (2 <= len(clean) < len(text) and any(char.isalnum() for char in omitted) and len(clean) >= len(text)*.55
                and score >= max(.82,confidence-.11)):
            punctuation = re.search(r"[。！？、…]+$", text)
            if punctuation and clean[-1] not in "。！？、…":
                clean += punctuation[0]
            fitted = line_layout(line, clean)
            prepared[index] = (line, clean, score, base_fit, fitted)
    regions = []
    for line, _, _, base_fit, fitted in prepared:
        if not fitted:
            line["fit"] = base_fit
            line.pop("cells", None)
    resolved = verify_conflicts(reader,character_reader,[entry[:3] for entry in prepared])
    verify_new_tail(reader,prepared,resolved)
    extend_stylized_lines(gray,reader,character_reader,prepared,resolved)
    for index,(line,text,confidence,_,_) in enumerate(prepared):
        line.update(resolved.get(index,{}))
        if line.get("text",text)!=text:
            line.pop("cells",None)
        fit_owned(line)
        text=trim_unsupported_mark(line,line.get("text",latin_width(text)))
        line.update(text=text, font=line["_depth"]/height, _recognition=confidence,
                    x=line["x"]/width, y=line["y"]/height, w=line["w"]/width, h=line["h"]/height)
        if dividers:
            line["panelRow"] = sum(line["y"]*height>(a+b)/2 for a,b in dividers)
        regions.append(line)
    regions=remove_duplicates(regions,width,height)
    regions.extend(standalone_dots(gray, regions, True))
    regions.extend(standalone_dots(gray, regions, False))
    for line in regions:
        line.setdefault("fit",[0,0,1,1])
    attach_bubbles(gray,regions)
    exclude_neighbor_ruby(regions)
    return [{key: value for key, value in line.items() if not key.startswith("_")} for line in regions]


def main():
    runtime = Path(sys.argv[1])
    cores = os.cpu_count() or 1
    threads = max(min(4, cores), min(8, cores // 2))
    cv2.setNumThreads(threads)
    detector = reader = character_reader = None
    for row in sys.stdin:
        try:
            request = json.loads(row)
            gray = page_image(request["data"])
            selection=request.get("selection")
            if selection and selection.get("portable"):
                image=selection_image(gray,selection)
                with BytesIO() as buffer:
                    image.save(buffer,format="PNG")
                    output={"selectionImage":base64.b64encode(buffer.getvalue()).decode("ascii"),
                            "selectionDimensions":image.size}
            elif request.get("documentDetails"):
                output = document_details(gray, request["documentDetails"])
            elif request.get("inspectDocument") and (layout := document_layout(gray)):
                output = layout
            else:
                if reader is None:
                    detector = onnx_session(runtime / "ctd.onnx", threads)
                    reader = LineReader(runtime / "manga-ocr-onnx", threads)
                    if len(sys.argv) > 2:
                        try:
                            character_reader = CharacterReader(Path(sys.argv[2]))
                        except Exception as error:
                            print(error, file=sys.stderr, flush=True)
                if selection:
                    output = recognize_selection(gray,selection,reader,character_reader)
                else:
                    output = {"regions": recognize(detector, reader, gray, character_reader)}
        except Exception as error:
            print(error, file=sys.stderr, flush=True)
            output = {"error": "COMIC_MODEL_FAILED"}
        print(json.dumps(output, ensure_ascii=True), flush=True)


if __name__ == "__main__":
    main()
