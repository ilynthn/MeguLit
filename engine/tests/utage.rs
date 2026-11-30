// SPDX-License-Identifier: GPL-3.0-or-later
use std::process::Command;
use serde_json::Value;

#[test]
fn decoded_utage_columns_drive_the_reader_model() {
    let result = Command::new("node")
        .arg("../validation/helpers/utage-model.cjs").output().unwrap();
    assert!(result.status.success(), "{}", String::from_utf8_lossy(&result.stderr));
    let model: Value = serde_json::from_slice(&result.stdout).unwrap();
    let rows = model.as_array().unwrap().iter()
        .flat_map(|s| s["records"].as_array().unwrap()).collect::<Vec<_>>();
    for kind in ["speaker-name", "dialogue", "narration", "choice", "comment", "ui", "system"] {
        assert!(rows.iter().any(|r| r["kind"] == kind), "missing {kind}");
    }
    for (name, color) in [("夢羽", "#e44989"), ("古賀", "#f05000")] {
        assert!(rows.iter().any(|r| r["kind"]=="dialogue" && r["speaker"]==name && r["color"]==color));
    }
    assert!(!rows.iter().any(|r| r["text"]=="てんびん座" && r["kind"]=="dialogue"));
    for row in &rows {
        let line: megulit_engine::Line = serde_json::from_value((*row).clone()).unwrap();
        assert!(!line.id.is_empty());
    }
    let group = &model[0]["choices"][0]["options"];
    assert_eq!(group[0]["target"], "*3DTestゆい");
    assert_eq!(group.as_array().unwrap().len(), 2);
}
