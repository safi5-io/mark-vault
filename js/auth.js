// Helpers for turning roll number + date of birth + PIN into Supabase login details.
// The student never sees the internal email. The PIN is the real secret.

async function makeLoginEmail(rollNumber, dob) {
    const cleanRoll = rollNumber.trim().toLowerCase().replace(/\s+/g, "");
    const bytes = new TextEncoder().encode("smp-v1|" + cleanRoll + "|" + dob);
    const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(hashBuffer))
        .map(function (b) { return b.toString(16).padStart(2, "0"); })
        .join("");
    return "s" + hex.slice(0, 40) + "@students.example.com";
}

function makePassword(pin, dob) {
    return "smp|" + pin + "|" + dob;
}


// Where to send a student after logging in
async function nextPageAfterLogin() {
    const result = await db
        .from("student_subjects")
        .select("subject_id", { count: "exact", head: true });

    if (result.error) return "dashboard.html";
    return result.count > 0 ? "dashboard.html" : "subjects.html";
}
