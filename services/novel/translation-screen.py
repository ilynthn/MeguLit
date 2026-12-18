# SPDX-License-Identifier: GPL-3.0-or-later
"""Score local sentence pairs in a short-lived CPU process. No networking."""
import json
import os
from pathlib import Path
import sys


def main():
    directory = Path(sys.argv[1])
    sys.path[:0] = [str(directory / "pylib"), sys.argv[2]]
    os.environ["TOKENIZERS_PARALLELISM"] = "false"
    os.environ["OPENBLAS_NUM_THREADS"] = "1"
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    model = ort.InferenceSession(str(directory / "model_quint8_avx2.onnx"), options,
                                 providers=["CPUExecutionProvider"])
    tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
    tokenizer.enable_truncation(max_length=128)
    tokenizer.enable_padding(pad_id=tokenizer.token_to_id("<pad>"), pad_token="<pad>")
    if "--probe" in sys.argv:
        return

    pairs = json.load(sys.stdin.buffer)
    # Encode each shared translation once. Keep the original order for ties.
    texts = sorted(dict.fromkeys(text for pair in pairs for text in pair), key=len)
    embeddings = {}
    for offset in range(0, len(texts), 32):
        batch = texts[offset:offset + 32]
        tokens = tokenizer.encode_batch(batch)
        feed = {
            "input_ids": np.asarray([t.ids for t in tokens], dtype=np.int64),
            "attention_mask": np.asarray([t.attention_mask for t in tokens], dtype=np.int64),
            "token_type_ids": np.asarray([t.type_ids for t in tokens], dtype=np.int64),
        }
        hidden, = model.run(["last_hidden_state"], feed)
        mask = feed["attention_mask"][:, :, None].astype(np.float32)
        mean = (hidden * mask).sum(axis=1) / mask.sum(axis=1)
        embeddings.update(zip(batch, mean / np.linalg.norm(mean, axis=1, keepdims=True)))
    json.dump([float(embeddings[a] @ embeddings[b]) for a, b in pairs], sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main()
