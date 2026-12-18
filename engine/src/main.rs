//! jpao: preview first, then repeat with --approve ID to apply that exact plan (ADR-0007).
//! Offline except the two explicit GitHub commands.
#![forbid(unsafe_code)]

mod check;
mod host;
mod policy;
mod project;
mod transaction;

use check::{DIR_FLAGS, Error, R, compact, inventory, refuse, rules};
use project::Args;
use rustix::fs::{FlockOperation, Mode};
use serde_json::{Value, json};
use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Duration;

const COMMANDS: [&str; 13] = [
    "discover",
    "recommend",
    "init",
    "check",
    "status",
    "doctor",
    "reassess",
    "promote",
    "upgrade",
    "resume",
    "rollback",
    "host",
    "host-rollback",
];
const USAGE: &str = "usage: jpao {discover,recommend,init,check,status,doctor,reassess,promote,upgrade,resume,rollback,host,host-rollback} [target]
            [--description TEXT] [--fact FACT] [--tier {foundation,moderate,advanced}]
            [--show-files] [--stack STACK] [--github] [--repo OWNER/NAME]
            [--receipt PATH] [--environment NAME] [--evidence FILE] [--json]
            [--approve ID | --dry-run]";

struct Cli {
    args: Args,
    target: PathBuf,
    repo: Option<String>,
    json: bool,
}

fn usage(message: &str) -> ! {
    eprintln!("{USAGE}\njpao: error: {message}");
    std::process::exit(2)
}

fn parse() -> Cli {
    let mut raw: Vec<String> = std::env::args().skip(1).collect();
    if raw.iter().any(|a| a == "-h" || a == "--help") {
        println!(
            "{USAGE}\n\nPreview first. Repeat with --approve ID to apply that exact plan.\n\n  --description TEXT  Project purpose, never credentials\n  --evidence FILE     Your reviewed release evidence record (JSON), for status\n  --receipt PATH      Private path outside target for undo and recovery (default ~/.jpao/receipts)"
        );
        std::process::exit(0)
    }
    let mut positional = vec![];
    let mut args = Args {
        command: String::new(),
        description: String::new(),
        fact: vec![],
        tier: None,
        show_files: false,
        stack: "auto".into(),
        github: false,
        receipt: None,
        environment: "production".into(),
        evidence: None,
        approve: None,
    };
    let (mut repo, mut json, mut dry_run) = (None, false, false);
    raw.reverse();
    while let Some(arg) = raw.pop() {
        if !arg.starts_with("--") || arg == "--" {
            positional.push(arg);
            continue;
        }
        let (flag, inline) = match arg.split_once('=') {
            Some((f, v)) => (f.to_owned(), Some(v.to_owned())),
            None => (arg.clone(), None),
        };
        let mut value = || {
            inline
                .clone()
                .or_else(|| raw.pop())
                .unwrap_or_else(|| usage(&format!("argument {flag}: expected one argument")))
        };
        match flag.as_str() {
            "--description" => args.description = value(),
            "--fact" => {
                let fact = value();
                if !rules().contains_key(&fact) {
                    usage(&format!("argument --fact: invalid choice: '{fact}'"));
                }
                args.fact.push(fact);
            }
            "--tier" => {
                let tier = value().to_lowercase();
                if !["foundation", "moderate", "advanced"].contains(&tier.as_str()) {
                    usage(&format!("argument --tier: invalid choice: '{tier}'"));
                }
                args.tier = Some(tier);
            }
            "--stack" => args.stack = value(),
            "--repo" => repo = Some(value()),
            "--receipt" => args.receipt = Some(PathBuf::from(value())),
            "--environment" => args.environment = value(),
            "--evidence" => args.evidence = Some(PathBuf::from(value())),
            "--approve" => args.approve = Some(value()),
            "--show-files" | "--github" | "--json" | "--dry-run" if inline.is_some() => {
                usage(&format!("argument {flag}: ignored explicit argument"))
            }
            "--show-files" => args.show_files = true,
            "--github" => args.github = true,
            "--json" => json = true,
            "--dry-run" => dry_run = true,
            _ => usage(&format!("unrecognized arguments: {arg}")),
        }
    }
    if dry_run && args.approve.is_some() {
        usage("argument --dry-run: not allowed with argument --approve");
    }
    let Some(command) = positional.first() else {
        usage("the following arguments are required: command")
    };
    if !COMMANDS.contains(&command.as_str()) {
        usage(&format!("argument command: invalid choice: '{command}'"));
    }
    if positional.len() > 2 {
        usage(&format!(
            "unrecognized arguments: {}",
            positional[2..].join(" ")
        ));
    }
    args.command = command.clone();
    let target = positional
        .get(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::current_dir().unwrap_or_default());
    let writes = [
        "init",
        "upgrade",
        "promote",
        "resume",
        "rollback",
        "host",
        "host-rollback",
    ];
    if args.approve.is_some() && !writes.contains(&args.command.as_str()) {
        usage("This command is read-only");
    }
    if matches!(args.command.as_str(), "check" | "status" | "doctor")
        && (args.github
            || !args.description.is_empty()
            || !args.fact.is_empty()
            || args.tier.is_some())
    {
        usage("Use reassess for hypothetical facts. Status reads only the installed record.");
    }
    if repo.is_some() && !args.command.starts_with("host") {
        usage("Only host operations accept --repo");
    }
    if args.approve.as_deref() == Some("") {
        args.approve = None;
    }
    Cli {
        args,
        target,
        repo,
        json,
    }
}

fn run(cli: &Cli) -> R<Value> {
    let target = transaction::absolute(&cli.target)?;
    if target != transaction::resolve(&cli.target)? || !target.is_dir() {
        return refuse("Choose an existing directory without symlink components");
    }
    let root = rustix::fs::open(&target, DIR_FLAGS, Mode::empty())?;
    let args = &cli.args;
    if args.approve.is_some()
        && rustix::fs::flock(&root, FlockOperation::NonBlockingLockExclusive).is_err()
    {
        return refuse("Another operation holds the target lock");
    }
    let st = rustix::fs::fstat(&root)?;
    let identity = format!("{}:{}", st.st_dev, st.st_ino);
    if matches!(args.command.as_str(), "resume" | "rollback") {
        // Undo only touches the receipt's captured paths. It must work even after
        // a target has grown larger than the normal discovery budget.
        let receipt = transaction::outside(args.receipt.as_deref(), &target)?;
        return transaction::recovery(
            &root,
            &target,
            &receipt,
            &args.command,
            args.approve.as_deref(),
            &identity,
        );
    }
    let inv = inventory(&root)?;
    if args.command.starts_with("host") {
        let host_args = host::HostArgs {
            command: &args.command,
            repo: cli.repo.as_deref(),
            receipt: args.receipt.clone(),
            approve: args.approve.as_deref(),
        };
        return host::manage(&host_args, &root, &target, &identity, &inv, None);
    }
    project::local(args, &root, &target, &identity, &inv)
}

const ORDER: &[&str] = &[
    "target",
    "recommended",
    "selected",
    "current",
    "confidence",
    "installation",
    "release",
    "authority",
    "host",
    "reasons",
    "questions",
    "errors",
    "limits",
    "sensitive",
    "conflicts",
    "declared",
    "components",
    "stackHint",
    "obligations",
    "deferred",
    "checks",
    "preview",
    "kept",
    "changes",
    "completed",
    "controls",
    "rollback",
    "policy",
    "bundle",
    "version",
    "revision",
    "snapshot",
    "receipt",
    "environment",
    "candidate",
    "repo",
    "branch",
    "producer",
    "settings",
    "state",
    "applied",
    "next",
    "approval",
    "audit",
    "requiresClearance",
];

/// Print the report. A closed output pipe (`| head`) ends quietly, never with a panic.
fn display(report: &Value, structured: bool) {
    use std::io::Write;
    let mut out = String::new();
    if structured {
        out.push_str(String::from_utf8_lossy(&check::encode(report)).trim_end());
        out.push('\n');
    } else {
        for key in ORDER {
            let value = &report[*key];
            if value.is_null() || value == &json!([]) {
                continue;
            }
            // Python str.capitalize(): first letter upper, the rest lower.
            let lower = key.to_lowercase();
            out.push_str(&format!("{}{}\n", lower[..1].to_uppercase(), &lower[1..]));
            match value {
                Value::Array(items) => {
                    for item in items {
                        out.push_str(&format!("  {}\n", compact(item)));
                    }
                }
                other => out.push_str(&format!("  {}\n", compact(other))),
            }
        }
    }
    let _ = std::io::stdout().lock().write_all(out.as_bytes());
}

fn main() -> ExitCode {
    let cli = parse();
    let structured = cli.json;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(45));
        display(
            &json!({"errors": ["Time budget exceeded. Check the receipt before retrying."],
                    "release": "blocked",
                    "next": "Inspect any private receipt before retrying. Preview resume for interrupted local writes."}),
            structured,
        );
        std::process::exit(2)
    });
    match run(&cli) {
        Ok(result) => {
            display(&result, structured);
            let failed = (cli.args.command == "check" || result["applied"] == true)
                && check::truthy(&result["errors"]);
            ExitCode::from(u8::from(failed))
        }
        Err(error) => {
            let message = match error {
                Error::Refusal(m) => m,
                _ => "Invalid configuration, unsafe path or inaccessible input.".into(),
            };
            display(
                &json!({"errors": [message], "release": "blocked",
                        "next": "Inspect any private receipt before retrying. Preview resume for interrupted local writes."}),
                structured,
            );
            ExitCode::from(2)
        }
    }
}
