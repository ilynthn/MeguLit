// SPDX-License-Identifier: GPL-3.0-or-later
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        build_reader_panel();
    }
    tauri_build::build()
}

fn build_reader_panel() {
    use std::{env, path::PathBuf, process::Command};
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let arch = match env::var("CARGO_CFG_TARGET_ARCH").unwrap().as_str() {
        "aarch64" => "arm64",
        "x86_64" => "x86_64",
        other => panic!("Unsupported macOS architecture {other}"),
    };
    let object = out.join("ReaderPanel.o");
    let status = Command::new("xcrun").args(["clang", "-arch", arch, "-fobjc-arc", "-Werror=unguarded-availability", "-c", "macos/ReaderPanel.m", "-o"])
        .arg(&object).status().expect("Start Apple clang");
    assert!(status.success(), "Build AppKit reader panel");
    let status = Command::new("xcrun").args(["ar", "rcs"])
        .arg(out.join("libmegulit_panel.a")).arg(object).status().expect("Start Apple ar");
    assert!(status.success(), "Archive AppKit reader panel");
    println!("cargo:rerun-if-changed=macos/ReaderPanel.h");
    println!("cargo:rerun-if-changed=macos/ReaderPanel.m");
    println!("cargo:rerun-if-changed=macos/ReaderKeys.h");
    println!("cargo:rustc-link-search=native={}",out.display());
    println!("cargo:rustc-link-lib=static=megulit_panel");
    for framework in ["AppKit", "WebKit", "CoreGraphics", "Carbon"] {
        println!("cargo:rustc-link-lib=framework={framework}");
    }
}
