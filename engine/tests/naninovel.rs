// SPDX-License-Identifier: GPL-3.0-or-later
use megulit_engine::model::Kind;
use megulit_engine::Line;
use std::process::Command;

#[test]
fn naninovel_rows_retain_types_formatting_and_choice_boundaries() {
    let result = Command::new("node")
        .arg("../validation/helpers/naninovel-model.cjs")
        .output()
        .unwrap();
    assert!(result.status.success(), "{}", String::from_utf8_lossy(&result.stderr));
    let scenes: serde_json::Value = serde_json::from_slice(&result.stdout).unwrap();
    let rows: Vec<Line> = serde_json::from_value(scenes[0]["records"].clone()).unwrap();
    for kind in [Kind::Dialogue, Kind::Narration, Kind::Choice, Kind::SpeakerName, Kind::Comment, Kind::Ui, Kind::System] {
        assert!(rows.iter().any(|r| r.kind == Some(kind)), "{kind:?}");
    }
    let spoken = rows.iter().find(|r| r.kind == Some(Kind::Dialogue)).unwrap();
    assert_eq!(spoken.speaker.as_deref(), Some("AnAn"));
    assert_eq!(spoken.colors[0].color, "#9c8eff");
    let ruby = rows.iter().find(|r| !r.readings.is_empty()).unwrap();
    assert_eq!(ruby.readings[0].reading, "かんしゅ");
    let groups = scenes[0]["choices"].as_array().unwrap();
    assert_eq!(groups.len(), 2);
    assert_eq!(groups[0]["options"][1]["target"], ".next");
    assert!(groups[1]["options"][0]["target"].is_null());
}
