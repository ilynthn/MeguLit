// SPDX-License-Identifier: GPL-3.0-or-later
use serde_json::Value;
use std::io::Write;
use std::process::{Command, Stdio};

fn classify(bytes: &[u8]) -> Value {
    let mut child = Command::new(env!("CARGO_BIN_EXE_megulit-engine"))
        .args(["classify", "fvp"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn().unwrap();
    child.stdin.take().unwrap().write_all(bytes).unwrap();
    let output = child.wait_with_output().unwrap();
    assert!(output.status.success(), "the offline FVP classifier must accept HCB input");
    serde_json::from_slice(&output.stdout).unwrap()
}

fn function(code: &mut Vec<u8>, argc: u8, body: &[u8]) -> [u8; 5] {
    let mut call = [2; 5];
    call[1..].copy_from_slice(&(code.len() as u32).to_le_bytes());
    code.extend([1,argc,0]);
    code.extend(body);
    code.push(4);
    call
}

// As in the trial, setup calls can pass NIL for a guarded default. Different
// ids, offsets and a different syscall table guard against build constants.
fn program(history_field: u8, choice_buffer: u8) -> Vec<u8> {
    let mut h = vec![0; 4];
    let formatter = function(&mut h,4,&[
        12,8,14,3,0x81,0x75,0,3,0,0, // 「
        12,3,16,251,3,0,0,
        12,8,14,3,0x81,0x76,0,3,0,0, // 」
    ]);
    let line = function(&mut h,4,&[&[16,251,16,252,16,253,16,254][..],&formatter].concat());
    function(&mut h,2,&[16,253,21,32,0,12,8,3,1,0,12,8,15,32,0,3,0,0]);
    let choice = function(&mut h,3,&[
        16,252,21,33,0,12,choice_buffer,15,33,0,3,0,0,
        16,252,21,34,0,12,7,15,34,0,3,0,0,
    ]);
    let history = function(&mut h,2,&[
        12,16,16,253,26,22,1, // buffer = 16 + row
        12,history_field,16,254,3,5,0,20,22,5,
        16,1,16,5,3,0,0,
    ]);
    let mut setup=vec![16,251,8,34,7];
    setup.extend(((h.len()+3+16) as u32).to_le_bytes());
    setup.extend([12,23,12,5,27,22,251]); // x defaults to 23 - 5
    setup.extend([12,71,12,3,16,251,16,252,3,3,0,12,3,16,253,16,254,3,4,0]);
    let body = function(&mut h,4,&setup);
    let mut init=Vec::new();
    for id in [8,choice_buffer,7,16,17,24] {
        init.extend([12,70+id,12,id,12,30,12,1,12,2,26,3,3,0,12,id,12,80,12,40,3,4,0]);
    }
    for x in [&[8][..], &[12,62], &[15,33,0]] {
        init.extend(x);
        init.extend([12,23,12,82,12,54]);
        init.extend(body);
    }
    init.extend([12,0,12,1]); init.extend(history);
    init.extend([16,0,16,1]); init.extend(history);
    init.extend([16,0,12,1,26,22,0,16,0,12,2,37,7]);
    let wrap_end=(h.len()+3+init.len()+8) as u32;
    init.extend(wrap_end.to_le_bytes());
    init.extend([12,0,22,0]);
    function(&mut h,0,&init);
    function(&mut h,0,&[&line[..],&choice].concat());
    let end = h.len() as u32;
    h[..4].copy_from_slice(&end.to_le_bytes());
    h.extend([0;11]);
    h.extend([6,0]);
    for (name,n) in [("TextPrint",2),("TextClear",1),("InputGetDown",0),
                     ("PrimSetText",4),("TextBuff",3),("HistoryGet",2)] {
        h.extend([n,name.len() as u8+1]);
        h.extend(name.as_bytes());h.push(0);
    }
    h
}

#[test]
fn only_proven_text_buffers_have_local_rectangles() {
    let result=classify(&program(1,6));
    let surfaces=result["localSurfaces"].as_array().unwrap();
    let mut actual:Vec<_>=surfaces.iter().map(|r| (
        r["role"].as_str().unwrap(),r["buffer"].as_u64().unwrap(),
        r["x"].as_i64().unwrap(),r["y"].as_i64().unwrap(),
        r["w"].as_u64().unwrap(),r["h"].as_u64().unwrap(),
    )).collect();
    actual.sort();
    assert_eq!(actual,[
        ("backlog",16,30,3,80,40),("backlog",17,30,3,80,40),
        ("choice",6,30,3,80,40),("choice",7,30,3,80,40),
        ("line",3,18,23,82,54),("line",3,62,23,82,54),
        ("name",8,30,3,80,40),
    ]);
    assert!(surfaces.iter().all(|s|s.get("layout").is_none()));
}

#[test]
fn unrelated_history_field_and_ambiguous_reuse_do_not_grant_roles() {
    let bytes=program(2,3);
    let result=classify(&bytes);
    let surfaces=result["localSurfaces"].as_array().unwrap();
    assert!(surfaces.iter().all(|s|s["role"]!="backlog" && s["buffer"]!=3));
    assert!(surfaces.iter().any(|s|s["buffer"]==7 && s["role"]=="choice"));
    assert!(classify(&bytes[..bytes.len()-1]).is_null());
}

#[test]
fn changed_branch_targets_and_mismatched_buffer_disable_only_their_own_rectangles() {
    let mut bytes=program(1,6);
    let find=|op: &[u8]|bytes.windows(op.len()).position(|w|w==op).unwrap();
    let wrap=find(&[16,0,12,2,37,7])+6;
    let guard=find(&[16,251,8,34,7])+5;
    let buffer_id=find(&[12,8,12,80,12,40,3,4,0])+1;
    bytes[wrap]^=1;
    bytes[guard]^=1;
    bytes[buffer_id]=7;
    let result=classify(&bytes);
    let buffers:Vec<_>=result["localSurfaces"].as_array().unwrap().iter()
        .map(|r|r["buffer"].as_i64().unwrap()).collect();
    assert_eq!(buffers,[16,6,7]);
}
