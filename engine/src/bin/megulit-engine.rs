// SPDX-License-Identifier: GPL-3.0-or-later
//! megulit-engine CLI: read a game folder offline and print its lines as JSON.
//!
//!   megulit-engine dump <game folder> [--out file.json] [--stats] [--only archive.xp3 ...] [--fields | --scn-fields]
//!   megulit-engine classify fvp < game.hcb  (local text surfaces, not screen positions)
//!
//! Exit codes: 0 lines found, 2 folder not recognised, 3 recognised but no lines (the caller falls back to the
//! old flow), 1 usage or I/O error. Output never contains local paths.

use std::path::PathBuf;
use std::process::ExitCode;

// Each JSON line is one already unpacked script from the existing archive provider.
fn parse_artemis(input: &str, fields: bool) -> Result<Vec<megulit_engine::Script>, Box<dyn std::error::Error>> {
    use megulit_engine::ScriptParser;
    use std::io::{BufRead, BufReader};
    #[derive(serde::Deserialize)]
    struct Scene { name: String, source: String }
    let mut scripts = Vec::new();
    for line in BufReader::new(std::fs::File::open(input)?).lines() {
        let scene: Scene = serde_json::from_str(&line?)?;
        let parsed = if fields {
            megulit_engine::artemis::parse_fields(&scene.name, scene.source.as_bytes())?
        } else {
            megulit_engine::artemis::Ast.parse(&scene.name, scene.source.as_bytes())?
        };
        if let Some(script) = parsed {
            scripts.push(script);
        }
    }
    Ok(scripts)
}

fn parse(engine: &str, input: &str, output: &str) -> Result<(), Box<dyn std::error::Error>> {
    use std::io::{BufReader, BufWriter};
    let scripts = match engine {
        "scn-fields" => megulit_engine::framed_scenes(input,megulit_engine::kirikiri::scn::scene_fields)?,
        "kag-lang"|"kag-lang-hant" => megulit_engine::kirikiri::KiriKiri::framed_lang(
            BufReader::new(std::fs::File::open(input)?), if engine=="kag-lang-hant" {"zh-Hant"} else {"zh-Hans"}
        )?,
        "kag" => megulit_engine::kirikiri::KiriKiri::framed_ks(BufReader::new(std::fs::File::open(input)?))?,
        "majiro" => megulit_engine::framed_scenes(input,megulit_engine::majiro::scene)?,
        "majiro-fields" => megulit_engine::framed_scenes(input,megulit_engine::majiro::scene_fields)?,
        "nexas" => megulit_engine::framed_scenes(input,megulit_engine::nexas::scene)?,
        "nexas-fields" => megulit_engine::framed_scenes(input,megulit_engine::nexas::scene_fields)?,
        "artemis" | "artemis-fields" => parse_artemis(input,engine=="artemis-fields")?,
        "catsystem2" | "catsystem2-original" => megulit_engine::catsystem2::parse(
            BufReader::new(std::fs::File::open(input)?),engine=="catsystem2-original")?,
        "catsystem2-fields" => megulit_engine::catsystem2::parse_fields(BufReader::new(std::fs::File::open(input)?))?,
        "catsystem2-text" => megulit_engine::catsystem2::decoded(BufReader::new(std::fs::File::open(input)?))?,
        "shiinario" => megulit_engine::framed_scenes(input,megulit_engine::shiinario::scene)?,
        "bgi" => megulit_engine::framed_scenes(input,megulit_engine::bgi::scene)?,
        "bgi-fields" => megulit_engine::framed_scenes(input,megulit_engine::bgi::scene_fields)?,
        "cmvs" | "cmvs-fields" => megulit_engine::cmvs::parse(
            BufReader::new(std::fs::File::open(input)?),engine=="cmvs-fields")?,
        "softpal" => megulit_engine::framed_scenes(input,megulit_engine::softpal::scene)?,
        "advhd" => megulit_engine::framed_scenes(input,megulit_engine::advhd::scene)?,
        "advhd-fields" => megulit_engine::framed_scenes(input,megulit_engine::advhd::scene_fields)?,
        "nscripter" => megulit_engine::nscripter::parse(BufReader::new(std::fs::File::open(input)?))?,
        "qlie" => megulit_engine::framed_scenes(input,megulit_engine::qlie::scene)?,
        "qlie-fields" => megulit_engine::framed_scenes(input,megulit_engine::qlie::scene_fields)?,
        "renpy" => megulit_engine::renpy::parse(BufReader::new(std::fs::File::open(input)?))?,
        "renpy-fields" => megulit_engine::renpy::parse_fields(BufReader::new(std::fs::File::open(input)?))?,
        "reallive" => megulit_engine::reallive::parse(BufReader::new(std::fs::File::open(input)?))?,
        "malie" => megulit_engine::framed_scenes(input,megulit_engine::malie::scene)?,
        "siglus" => megulit_engine::siglus::parse(BufReader::new(std::fs::File::open(input)?))?,
        "yuris" => megulit_engine::yuris::parse(BufReader::new(std::fs::File::open(input)?))?,
        "yuris-fields" => megulit_engine::yuris::parse_fields(BufReader::new(std::fs::File::open(input)?))?,
        "tyrano" => megulit_engine::tyrano::parse(BufReader::new(std::fs::File::open(input)?))?,
        "tyrano-fields" => megulit_engine::tyrano::parse_fields(BufReader::new(std::fs::File::open(input)?))?,
        "fvp" => megulit_engine::framed_scenes(input,megulit_engine::fvp::scene_live)?,
        "fvp-fields" => megulit_engine::framed_scenes(input,megulit_engine::fvp::scene)?,
        _ => return Err("unknown script parser".into()),
    };
    #[derive(serde::Serialize)]
    struct Parsed { scripts: Vec<megulit_engine::Script> }
    let mut writer = BufWriter::new(std::fs::File::create(output)?);
    serde_json::to_writer(&mut writer, &Parsed { scripts })?;
    std::io::Write::flush(&mut writer)?;
    Ok(())
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args == ["classify", "cmvs"] || args == ["classify", "fvp"] {
        let mut bytes = Vec::new();
        if std::io::Read::read_to_end(&mut std::io::stdin().lock(), &mut bytes).is_err() { return ExitCode::FAILURE; }
        let out = std::io::stdout().lock();
        let written = if args[1] == "fvp" {
            serde_json::to_writer(out, &megulit_engine::fvp::classify(&bytes))
        } else {
            serde_json::to_writer(out, &megulit_engine::cmvs::classify(&bytes))
        };
        return match written {
            Ok(()) => ExitCode::SUCCESS, Err(_) => ExitCode::FAILURE,
        };
    }
    if let [cmd, engine, input, output] = args.as_slice() {
        if cmd == "parse" {
            return match parse(engine, input, output) {
                Ok(()) => ExitCode::SUCCESS,
                Err(e) => { eprintln!("{e}"); ExitCode::FAILURE }
            };
        }
    }
    if args.first().map(String::as_str) != Some("dump") || args.len() < 2 {
        eprintln!("usage: megulit-engine dump <game folder> [--out file.json] [--stats] [--only archive.xp3 ...] [--fields | --scn-fields]");
        return ExitCode::from(1);
    }
    let dir = PathBuf::from(&args[1]);
    let out = args.iter().position(|a| a == "--out").and_then(|i| args.get(i + 1)).map(PathBuf::from);
    let stats_only = args.iter().any(|a| a == "--stats");
    let only: Vec<String> = args.iter().enumerate().filter(|(i, _)| *i > 0 && args[i - 1] == "--only").map(|(_, a)| a.clone()).collect();
    let scn_only = args.iter().any(|a| a == "--scn-fields");
    let result = if scn_only || args.iter().any(|a| a == "--fields") {
        megulit_engine::kirikiri::KiriKiri { only }.extract_fields(&dir,scn_only)
    } else if only.is_empty() {
        megulit_engine::extract(&dir)
    } else {
        use megulit_engine::Backend;
        megulit_engine::kirikiri::KiriKiri { only }.extract(&dir)
    };
    let x = match result {
        Ok(x) => x,
        Err(e) if e.code == "NO_BACKEND" => {
            eprintln!("{}", e);
            return ExitCode::from(2);
        }
        Err(e) => {
            eprintln!("{}", e);
            return ExitCode::from(1);
        }
    };
    let json = if stats_only {
        serde_json::to_string_pretty(&serde_json::json!({"engine": x.engine, "format": x.format, "stats": x.stats, "problems": x.problems}))
    } else {
        serde_json::to_string(&x)
    }
    .expect("serialisable");
    match out {
        Some(p) => {
            if let Err(e) = std::fs::write(&p, json) {
                eprintln!("IO: {}", e);
                return ExitCode::from(1);
            }
            eprintln!("{} scripts, {} lines, {} ms", x.stats.scripts, x.stats.lines, x.stats.ms);
        }
        None => println!("{}", json),
    }
    if x.stats.lines == 0 {
        ExitCode::from(3)
    } else {
        ExitCode::SUCCESS
    }
}
