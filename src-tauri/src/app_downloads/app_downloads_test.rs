use std::collections::HashSet;
use std::path::{Path, PathBuf};

use super::*;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "fw-hypercortex-downloads-test-{name}-{}",
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn default_download_dir_and_records_file_follow_data_dir_layout() {
    assert_eq!(
        default_download_dir_for(Path::new("app/data")),
        PathBuf::from("app/data/downloads")
    );
    assert_eq!(
        records_file_for(Path::new("app/data")),
        PathBuf::from("app/data/state/downloads.json")
    );
}

#[test]
fn updates_live_progress_speed_and_throttles_emits() {
    let mut progress = LiveDownloadProgress {
        bytes_received: 0,
        total_bytes: Some(1_000_000),
        speed_bytes_per_sec: None,
        last_sample_bytes: 0,
        last_sample_ms: 1000,
        last_emit_ms: 1000,
    };
    assert!(!update_progress_sample(
        &mut progress,
        50_000,
        Some(1_000_000),
        1050
    ));
    assert!(update_progress_sample(
        &mut progress,
        250_000,
        Some(1_000_000),
        1500
    ));
    assert_eq!(progress.bytes_received, 250_000);
    assert_eq!(progress.speed_bytes_per_sec, Some(500_000));
    assert!(update_progress_sample(
        &mut progress,
        1_000_000,
        Some(1_000_000),
        1520
    ));
}

#[test]
fn sanitizes_unsafe_and_reserved_filenames() {
    assert_eq!(
        sanitize_download_filename("report:2026?.pdf"),
        "report_2026_.pdf"
    );
    assert_eq!(sanitize_download_filename("../dir/hello.txt"), "hello.txt");
    assert_eq!(sanitize_download_filename("trailing... "), "trailing");
    assert_eq!(sanitize_download_filename("CON.txt"), "_CON.txt");
    assert_eq!(sanitize_download_filename("   "), "download");
}

#[test]
fn derives_filename_from_destination_url_or_data_mime() {
    let url = tauri::Url::parse("https://example.com/files/%E6%B5%8B%E8%AF%95%201.pdf").unwrap();
    assert_eq!(
        derive_suggested_filename(
            Path::new("C:/Downloads/多面能力演示.png"),
            Some(&url),
            url.as_str()
        ),
        "多面能力演示.png"
    );
    assert_eq!(
        derive_suggested_filename(Path::new(""), Some(&url), url.as_str()),
        "测试 1.pdf"
    );
    let data_url = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=";
    assert_eq!(
        derive_suggested_filename(Path::new(""), None, data_url),
        "download.svg"
    );
}

#[test]
fn resolves_unique_download_path_across_disk_and_reserved_paths() {
    let dir = temp_dir("unique-path");
    let first = dir.join("mindmap.png");
    std::fs::write(&first, b"existing").unwrap();

    let mut reserved = HashSet::new();
    reserved.insert(normalize_path_key(&dir.join("mindmap (1).png")));

    let resolved = resolve_unique_download_path(&dir, "mindmap.png", &reserved);
    assert_eq!(resolved, dir.join("mindmap (2).png"));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn summarizes_large_data_url_without_bloating_storage() {
    let huge = format!("data:image/png;base64,{}", "A".repeat(5000));
    let summary = summarize_raw_url(&huge);
    assert_eq!(summary, "data:image/png;base64");
}

#[test]
fn persists_reconciles_interrupted_and_detects_deleted_files() {
    let dir = temp_dir("persist-reload");
    let existing_file = dir.join("kept.png");
    std::fs::write(&existing_file, b"png-bytes").unwrap();
    let missing_file = dir.join("removed.png");
    let file = records_file_for(&dir);

    let records = vec![
        DownloadRecord {
            id: "dl-1".to_string(),
            file_name: "kept.png".to_string(),
            file_path: existing_file.display().to_string(),
            url: "blob:http://tauri.localhost/1".to_string(),
            status: DownloadStatus::Completed,
            bytes_size: Some(9),
            started_at_ms: 100,
            finished_at_ms: Some(200),
            error: None,
        },
        DownloadRecord {
            id: "dl-2".to_string(),
            file_name: "removed.png".to_string(),
            file_path: missing_file.display().to_string(),
            url: "blob:http://tauri.localhost/2".to_string(),
            status: DownloadStatus::Completed,
            bytes_size: Some(9),
            started_at_ms: 210,
            finished_at_ms: Some(220),
            error: None,
        },
        DownloadRecord {
            id: "dl-3".to_string(),
            file_name: "half.mp4".to_string(),
            file_path: dir.join("half.mp4").display().to_string(),
            url: "blob:http://tauri.localhost/3".to_string(),
            status: DownloadStatus::InProgress,
            bytes_size: None,
            started_at_ms: 300,
            finished_at_ms: None,
            error: None,
        },
    ];

    write_records_file(&file, &records).unwrap();
    let mut reloaded = read_records_file(&file);
    assert_eq!(reloaded.len(), 3);
    assert!(reconcile_interrupted_on_load(&mut reloaded, 999));

    let payload = build_payload(&reloaded, &HashMap::new(), dir.display().to_string());
    assert!(payload.items[0].file_exists);
    assert!(!payload.items[1].file_exists);
    assert_eq!(payload.items[2].status, DownloadStatus::Failed);
    assert_eq!(payload.items[2].finished_at_ms, Some(999));
    assert_eq!(payload.active_count, 0);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn matches_in_progress_download_by_path_before_url() {
    let records = vec![
        DownloadRecord {
            id: "dl-2".to_string(),
            file_name: "file (1).bin".to_string(),
            file_path: r"C:\data\downloads\file (1).bin".to_string(),
            url: "blob:http://tauri.localhost/file".to_string(),
            status: DownloadStatus::InProgress,
            bytes_size: None,
            started_at_ms: 20,
            finished_at_ms: None,
            error: None,
        },
        DownloadRecord {
            id: "dl-1".to_string(),
            file_name: "file.bin".to_string(),
            file_path: r"C:\data\downloads\file.bin".to_string(),
            url: "blob:http://tauri.localhost/file".to_string(),
            status: DownloadStatus::InProgress,
            bytes_size: None,
            started_at_ms: 10,
            finished_at_ms: None,
            error: None,
        },
    ];

    let target_key = normalize_path_key(Path::new(r"C:\data\downloads\file.bin"));
    assert_eq!(
        find_matching_in_progress(
            &records,
            Some(&target_key),
            "blob:http://tauri.localhost/file"
        ),
        Some(1)
    );
}
