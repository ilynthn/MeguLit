// SPDX-License-Identifier: GPL-3.0-or-later
use megulit_engine::nscripter::parse;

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
