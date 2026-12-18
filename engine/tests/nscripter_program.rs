// SPDX-License-Identifier: GPL-3.0-or-later
use megulit_engine::nscripter::parse;

fn menu_program(command: &str) -> Vec<megulit_engine::model::Script> {
    let source = format!("*define\r\ngame\r\n*start\r\n分かれ道だ。@\r\n{command}\r\n次のページ。\\\r\n");
    let program = serde_json::json!({"speakerNote":"","files":[{"name":"0.txt","source":source}]});
    parse(program.to_string().as_bytes()).unwrap()
}

#[test]
fn wrapped_choices_keep_labels_destinations_and_surrounding_clicks() {
    for op in ["select", "selgosub"] {
        for join in [" ", "  \r\n\t\t"] {
            let command = format!("{op}\t\"　１、上, 下\", *up,{join}\"　２、右へ\", *right,{join}\"　３、左へ\", *left ; menu");
            let scripts = menu_program(&command);
            assert_eq!(scripts.len(), 1, "{command}");
            let story = &scripts[0];
            assert_eq!(story.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), ["分かれ道だ。", "次のページ。"]);
            assert_eq!(story.choices.len(), 1);
            let group = &story.choices[0];
            assert_eq!((group.id.as_str(), group.after), ("0.txt#*start:5", 0));
            assert_eq!(group.options.iter().map(|o| (o.text.as_str(), o.target.as_deref())).collect::<Vec<_>>(), [
                ("　１、上, 下", Some("*up")), ("　２、右へ", Some("*right")), ("　３、左へ", Some("*left"))
            ]);
            assert_eq!(story.lines[1].id, if join == " " { "0.txt#*start:6/0" } else { "0.txt#*start:8/0" });
        }
    }
}

#[test]
fn incomplete_menu_cannot_borrow_a_label_or_another_statement() {
    for tail in ["", "*route", "pretextgosub *tag", "\"途中まで\"", "\"可変\", $route"] {
        assert!(menu_program(&format!("select \"先へ\", *go,\r\n{tail}")).is_empty(), "{tail}");
    }
}

#[test]
fn unrelated_or_stale_assignments_do_not_become_displayed_text() {
    for display in ["$other", "gosub *change\n$line"] {
        let source = format!("*define\n*start\nまえ。@\nmov $line,\"ほかの値。\"\n{display}\nあと。@\n");
        let program = serde_json::json!({"speakerNote":"","files":[{"name":"0.txt","source":source}]});
        let scripts = parse(program.to_string().as_bytes()).unwrap();
        let shown: Vec<_> = scripts.iter().flat_map(|s|s.lines.iter().map(|l|l.text.as_str())).collect();
        assert_eq!(shown, ["まえ。", "あと。"], "{display}");
    }
}

#[test]
fn ep1_variable_display_does_not_discard_the_other_clicks() {
    let bytes: Vec<_> = include_bytes!("nscripter-ep1-vars.dat").iter().map(|b| b ^ 0x84).collect();
    let (source,_,errors)=encoding_rs::SHIFT_JIS.decode(&bytes);
    assert!(!errors);
    let program=serde_json::json!({"speakerNote":"","files":[{"name":"nscript.dat","source":source}]});
    let scripts=parse(program.to_string().as_bytes()).unwrap();
    let shown:Vec<_>=scripts.iter().flat_map(|s|s.lines.iter().map(|l|l.text.as_str())).collect();
    assert_eq!(shown,["Chasan、Arel、Phorlakh、そしてTaliahad。","そして斜め四方には四大の王たちの名。",
                      "Ariel.、Seraph、Tharshis、そしてCherub。","…合ってる？」"]);
}
