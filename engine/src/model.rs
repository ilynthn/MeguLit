// SPDX-License-Identifier: GPL-3.0-or-later
//! The one line model every backend produces (serialised as the engine's JSON output).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    Dialogue, Narration, Choice, SpeakerName, Comment, Ui, System,
    Monologue, Title, Recollection, Subtitle, Lyrics, Template,
    #[default]
    Unknown,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct ColorSpan { pub start: usize, pub end: usize, pub color: String }

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct RubySpan { pub start: usize, pub end: usize, pub reading: String }

/// Plain alternatives authored at the same position in a KAG message.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Branch { pub start: usize, pub end: usize, pub options: Vec<String> }

/// Writable text area in native canvas pixels, with the origin at the top left.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct LineLayout {
    pub client: [u32; 2],
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u32>,
    /// Distance between consecutive baselines, including the font height.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub step: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<String>,
}

/// Ranges and zero-width controls use offsets in the final UTF-16 text.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Effect {
    pub start: usize, pub end: usize,
    #[serde(rename="type")]
    pub kind: String,
    pub value: String,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct Control {
    pub at: usize,
    #[serde(rename="type")]
    pub kind: String,
    /// A zero-width variable may occupy the same offset as this control.
    #[serde(rename="beforeRef", skip_serializing_if="Option::is_none")]
    pub before_ref: Option<bool>,
    /// A duration carries its unit. Cursor coordinates are local to the
    /// text printer and never replace the containing window's rectangle.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub y: Option<i32>,
}

impl Control {
    pub fn new(at: usize, kind: &str) -> Self {
        Self { at, kind:kind.into(), before_ref:None, value:None, x:None, y:None }
    }
}

/// Script window coordinates may be known before the canvas or margins.
/// Keep those separate from a fully resolved LineLayout used for drawing.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct MessageWindow {
    #[serde(rename="type",skip_serializing_if="Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub id: Option<String>,
    /// Side of a chat bubble. The text within it can still be left aligned.
    #[serde(skip_serializing_if="Option::is_none")]
    pub side: Option<String>,
    /// KAG's backing buffer is independent of a line's page break flag.
    #[serde(skip_serializing_if="Option::is_none")]
    pub page: Option<String>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub vertical: Option<bool>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub x: Option<i32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub y: Option<i32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub w: Option<u32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub h: Option<u32>,
}

/// Preserve the channel separately from a character the script identifies.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(untagged)]
pub enum VoiceChannel {
    Number(u32),
    Name(String),
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct VoiceTrack {
    pub voice: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel: Option<VoiceChannel>,
    #[serde(rename = "voiceOwner", skip_serializing_if = "Option::is_none")]
    pub voice_owner: Option<String>,
}

/// A substitution in the final text, measured in UTF-16 code units. The
/// range stays empty until the reader observes its value in this utterance.
#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
pub struct TextRef {
    pub start: usize,
    pub end: usize,
    #[serde(rename = "ref")]
    pub reference: String,
}

/// One shown line. `id` is stable for a given release: `<script>#<index>`.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(default)]
pub struct Line {
    /// Purpose of non-dialogue records, e.g. a write to the history buffer.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub refs: Vec<TextRef>,
    #[serde(rename="speakerId",skip_serializing_if = "Option::is_none")]
    pub speaker_id: Option<String>,
    /// Colour of the nameplate text, independent of message spans.
    #[serde(rename="speakerColor",skip_serializing_if = "Option::is_none")]
    pub speaker_color: Option<String>,
    #[serde(rename="speakerRef",skip_serializing_if = "Option::is_none")]
    pub speaker_ref: Option<String>,
    #[serde(rename="voiceOwner",skip_serializing_if = "Option::is_none")]
    pub voice_owner: Option<String>,
    #[serde(rename = "voiceTracks", skip_serializing_if = "Vec::is_empty")]
    pub voice_tracks: Vec<VoiceTrack>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window: Option<MessageWindow>,
    /// Explicit line defaults can be known without the canvas or margins.
    /// Inline changes still use localized Effect spans.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub backlog: Option<bool>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub effects: Vec<Effect>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub controls: Vec<Control>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub layout: Option<LineLayout>,
    pub id: String,
    pub index: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kind: Option<Kind>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub branches: Vec<Branch>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub colors: Vec<ColorSpan>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub readings: Vec<RubySpan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speaker: Option<String>,
    /// Additional verbatim forms drawn by the script, e.g. a name joined to the body.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub aliases: Vec<String>,
    /// Original text as the game shows it, markup removed, "\n" where the game breaks the line.
    pub text: String,
    /// The game's own readings: [base, reading] pairs in reading order.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub ruby: Vec<[String; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice: Option<String>,
    /// Text colour the script sets for this line, "#rrggbb".
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// Declared text track. "und" identifies a source statement with no declaration.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lang: Option<String>,
    /// Base statement paired with this translation by the engine's own key.
    #[serde(rename="sourceText",skip_serializing_if = "Option::is_none")]
    pub source_text: Option<String>,
    /// The release's own translations of this line, by BCP 47 tag ("en", "zh-Hans", "zh-Hant").
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub langs: BTreeMap<String, String>,
    /// Starts a new page (the text window is cleared before it).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub page: bool,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct ChoiceOption {
    pub text: String,
    /// Declared text track. "und" identifies a source statement with no declaration.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lang: Option<String>,
    /// Base statement paired with this translation by the engine's own key.
    #[serde(rename="sourceText",skip_serializing_if = "Option::is_none")]
    pub source_text: Option<String>,
    /// Captions may use the same inline script syntax as message text.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub ruby: Vec<[String; 2]>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub readings: Vec<RubySpan>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub controls: Vec<Control>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub colors: Vec<ColorSpan>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub effects: Vec<Effect>,
    /// Source expressions describe this branch. The reader never evaluates them.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub condition: Option<String>,
    #[serde(rename="setExpression",skip_serializing_if = "Option::is_none")]
    pub set_expression: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selection: Option<u64>,
    /// The VM decides availability. Only offer this option after observing it.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub conditional: bool,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub langs: BTreeMap<String, String>,
    /// Where the option leads (label, storage or tag), when the script says.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(rename="targetKind",skip_serializing_if="Option::is_none")]
    pub target_kind: Option<&'static str>,
}

/// A choice shown after line `after` (-1: before the first line).
#[derive(Debug, Clone, Default, Serialize, PartialEq)]
pub struct Choice {
    pub id: String,
    pub after: i64,
    pub options: Vec<ChoiceOption>,
    /// Some labels or visibility are resolved at runtime. Display the observed subset.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub partial: bool,
    /// Cancellation is a separate branch, never an extra visible option.
    #[serde(rename="cancelTarget",skip_serializing_if="Option::is_none")]
    pub cancel_target: Option<String>,
    #[serde(rename="cancelTargetKind",skip_serializing_if="Option::is_none")]
    pub cancel_target_kind: Option<&'static str>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Script {
    pub name: String,
    /// Archive file name the script came from (no folder: output never carries local paths).
    pub archive: String,
    /// False when a later archive (patch.xp3 over scn.xp3) replaces this copy.
    pub active: bool,
    pub lines: Vec<Line>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub choices: Vec<Choice>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct ArchiveStats {
    pub name: String,
    pub entries: usize,
    pub encrypted: usize,
    /// The cipher used, "plain", or "unknown" when no known one fits (then the old flow takes over).
    pub cipher: String,
    pub scripts: usize,
    pub lines: usize,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Stats {
    pub archives: Vec<ArchiveStats>,
    pub scripts: usize,
    pub lines: usize,
    pub choices: usize,
    pub ms: u128,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Extraction {
    pub schema: u32,
    pub engine: String,
    /// "scn" (KiriKiri Z scene files) or "ks" (KAG scenario text).
    pub format: String,
    pub scripts: Vec<Script>,
    pub stats: Stats,
    /// Why parts could not be read; empty when everything was. A non-empty list with no lines means: fall back.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub problems: Vec<String>,
}

impl Extraction {
    /// Active lines in script order, the sequence a game plays through.
    pub fn active_lines(&self) -> impl Iterator<Item = &Line> {
        self.scripts.iter().filter(|s| s.active).flat_map(|s| s.lines.iter())
    }
}

#[cfg(test)]
mod tests {
    use super::Line;
    use serde_json::json;

    #[test]
    fn unrelated_readers_keep_their_dialogue_and_menu_wire_format() {
        let data = json!({"id":"story#5","index":5,"text":"帰ろう","langs":{"en":"Go home"}});
        let line: Line = serde_json::from_value(data.clone()).unwrap();
        assert_eq!(serde_json::to_value(line).unwrap(), data);
        let option = super::ChoiceOption {text:"帰る".into(), target:Some("home".into()), ..Default::default()};
        assert_eq!(serde_json::to_value(option).unwrap(), json!({"text":"帰る","target":"home"}));
    }

    #[test]
    fn voice_tracks_preserve_distinct_channels_without_inventing_a_primary_clip() {
        let data = json!({"id":"both#0","index":0,"text":"またね","voiceTracks":[
            {"voice":"sora_001","channel":0,"voiceOwner":"sora"},
            {"voice":"yuu_002","channel":2},
            {"voice":"other.ogg","channel":"charOTHER"}
        ]});
        let line: Line = serde_json::from_value(data.clone()).unwrap();
        assert_eq!(serde_json::to_value(&line).unwrap(), data);
        assert_eq!(line.voice, None);
    }

    #[test]
    fn cursor_coordinates_and_timed_pauses_round_trip_without_enriching_plain_clicks() {
        let data = json!({"id":"main#4","index":4,"text":"星明かり","controls":[
            {"at":0,"type":"cursor","x":12,"y":-3},
            {"at":1,"type":"pause","value":"150ms"},{"at":4,"type":"wait"}
        ]});
        let line: Line = serde_json::from_value(data.clone()).unwrap();
        assert_eq!(serde_json::to_value(&line).unwrap(), data);
        assert_eq!(line.controls[2], super::Control::new(4,"wait"));
    }

    #[test]
    fn authored_typography_does_not_require_a_resolved_rect() {
        let data = json!({"id":"main#1","index":1,"text":"星空","size":28,"align":"center"});
        let line: Line = serde_json::from_value(data.clone()).unwrap();
        assert_eq!(serde_json::to_value(&line).unwrap(), data);
        assert!(line.layout.is_none());
        let old = json!({"id":"main#2","index":2,"text":"朝"});
        let plain: Line = serde_json::from_value(old.clone()).unwrap();
        assert_eq!(serde_json::to_value(plain).unwrap(), old);
    }
}
