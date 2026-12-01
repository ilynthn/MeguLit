// SPDX-License-Identifier: GPL-3.0-or-later
use megulit_engine::{model::Kind, Line};
use std::process::Command;

#[test]
fn consumes_07th_bilingual_script_instructions() {
    let script = r#"
const reader=require('../services/original-engines/higurashi.cjs');
const raw=require('fs').readFileSync('../validation/helpers/higurashi-semantic.txt');
const result=reader.parse(raw,'wata_001.txt');
console.log(JSON.stringify(result.model?.records || []));
"#;
    let out = Command::new("node").args(["-e", script]).output().unwrap();
    assert!(out.status.success());
    let rows: Vec<Line> = serde_json::from_slice(&out.stdout).unwrap();
    for kind in [Kind::Dialogue, Kind::Narration, Kind::Choice, Kind::SpeakerName,
                 Kind::Comment, Kind::Ui, Kind::System] {
        assert!(rows.iter().any(|r| r.kind == Some(kind)), "missing {kind:?}");
    }
    let name = rows.iter().find(|r| r.kind == Some(Kind::SpeakerName)).unwrap();
    assert_eq!(name.colors[0].color, "#f5e6d3");
}
