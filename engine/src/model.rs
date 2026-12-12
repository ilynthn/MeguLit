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
}

/// Script window coordinates may be known before the canvas or margins.
/// Keep those separate from a fully resolved LineLayout used for drawing.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
pub struct MessageWindow {
    #[serde(rename="type",skip_serializing_if="Option::is_none")]
    pub kind: Option<String>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub id: Option<String>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub x: Option<i32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub y: Option<i32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub w: Option<u32>,
    #[serde(skip_serializing_if="Option::is_none")]
    pub h: Option<u32>,
}

/// One shown line. `id` is stable for a given release: `<script>#<index>`.
#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq)]
#[serde(default)]
pub struct Line {
    #[serde(rename="speakerId",skip_serializing_if = "Option::is_none")]
    pub speaker_id: Option<String>,
    #[serde(rename="voiceOwner",skip_serializing_if = "Option::is_none")]
    pub voice_owner: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window: Option<MessageWindow>,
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
