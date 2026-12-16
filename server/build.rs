fn main() {
    // sqlx::migrate! embeds the migrations at compile time; rebuild when they change.
    println!("cargo:rerun-if-changed=migrations");

    // Give the Windows executable the app icon (made by scripts/make-icons.py).
    println!("cargo:rerun-if-changed=app.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("app.ico")
            .set("ProductName", "MIESC Volunteer Check-In")
            .set("FileDescription", "MIESC Volunteer Check-In");
        res.compile().expect("failed to embed the Windows icon");
    }
}
