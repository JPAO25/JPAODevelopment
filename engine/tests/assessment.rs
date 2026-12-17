use serde_json::{Value, json};
use std::{
    io::Write,
    process::{Command, Stdio},
};

fn call(raw: &[u8], args: &[&str], status: i32) -> Value {
    let mut child = Command::new(env!("CARGO_BIN_EXE_jpao-assess"))
        .args(args)
        .env_clear()
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(raw).unwrap();
    let out = child.wait_with_output().unwrap();
    assert_eq!(out.status.code(), Some(status));
    assert!(out.stderr.is_empty());
    let v: Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(v["preview_only"], true);
    assert!(v.get("approval").is_none());
    v
}
fn request() -> Value {
    json!({"schema":1,"policy":1,"description":"","declared":[],"observed":[],"incomplete":false})
}
#[test]
fn conservative_selection() {
    let mut v = request();
    v["description"] = json!("offline prototype");
    v["observed"] = json!(["accounts"]);
    v["current"] = json!("Advanced");
    let p = call(v.to_string().as_bytes(), &[], 0);
    assert_eq!(p["recommended"], "Moderate");
    assert_eq!(p["selected"], "Advanced");
    assert_eq!(p["confidence"], "low");
    v["requested"] = json!("Moderate");
    assert_eq!(
        call(v.to_string().as_bytes(), &[], 2)["error"],
        "below minimum"
    );
}
#[test]
fn reject_ambiguous_or_unsafe_requests() {
    let base = request().to_string();
    for bytes in [
        vec![b' '; 65537],
        format!("{{\"policy\":1,{}", &base[1..]).into_bytes(),
        b"[]".to_vec(),
        b"{}{}".to_vec(),
        vec![0xff],
    ] {
        call(&bytes, &[], 2);
    }
    call(&[], &["--approve"], 2);
    for (field, val) in [
        ("schema", json!(2)),
        ("policy", json!(2)),
        ("requested", json!("custom")),
        ("observed", json!(["unknown"])),
        ("apply", json!(true)),
        ("description", json!(null)),
    ] {
        let mut v = request();
        v[field] = val;
        call(v.to_string().as_bytes(), &[], 2);
    }
}
#[test]
fn no_input_echo() {
    let mut v = request();
    v["description"] = json!("PRIVATE_SENTINEL Payments");
    v["incomplete"] = json!(true);
    let p = call(v.to_string().as_bytes(), &[], 0);
    assert_eq!(p["recommended"], "Advanced");
    assert_eq!(p["confidence"], "low");
    assert!(!p.to_string().contains("PRIVATE_SENTINEL"));
}
