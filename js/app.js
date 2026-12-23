// TEMPORARY: lets us walk through the screens before Supabase exists.
// Real registration, login and data will replace this later.

// ----- Registration page: create a real account -----
const registerForm = document.getElementById("registerForm");
if (registerForm) {
    const regMessage = document.getElementById("formMessage");
    const regButton = registerForm.querySelector("button[type='submit']");

    function setRegMessage(text) {
        regMessage.textContent = text;
    }

    registerForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        setRegMessage("");

        const fullName = document.getElementById("fullName").value.trim();
        const rollNumber = document.getElementById("rollNumber").value.trim();
        const schoolName = document.getElementById("schoolName").value.trim();
        const dob = document.getElementById("dob").value;
        const pin = document.getElementById("pin").value;

        if (!/^[0-9]{6}$/.test(pin)) {
            setRegMessage("Your PIN must be exactly 6 digits.");
            return;
        }
        if (dob === "" || new Date(dob) > new Date()) {
            setRegMessage("Please enter a valid date of birth.");
            return;
        }

        regButton.disabled = true;
        setRegMessage("Creating your account...");

        try {
            const email = await makeLoginEmail(rollNumber, dob);
            const result = await db.auth.signUp({
                email: email,
                password: makePassword(pin, dob),
                options: {
                    data: {
                        full_name: fullName,
                        roll_number: rollNumber,
                        school_name: schoolName,
                        date_of_birth: dob
                    }
                }
            });

            if (result.error) {
                const err = result.error;
                if (err.code === "user_already_exists" || /already/i.test(err.message)) {
                    setRegMessage("An account already exists for this roll number and date of birth. Try logging in.");
                } else if (err.status === 429) {
                    setRegMessage("Too many attempts. Please wait a few minutes and try again.");
                } else if (/database error/i.test(err.message)) {
                    setRegMessage("Could not create the account. This roll number may already be registered for this school.");
                } else {
                    setRegMessage("Could not create the account: " + err.message);
                }
                regButton.disabled = false;
                return;
            }

            if (!result.data.session) {
                setRegMessage("Account created, but email confirmation is still turned on in Supabase. Turn it off, then log in.");
                regButton.disabled = false;
                return;
            }

            // Temporary: dashboard greeting still reads this until we load the real profile
            localStorage.setItem("tempStudentName", fullName);
            window.location.href = "subjects.html";

        } catch (problem) {
            setRegMessage("Something went wrong. Check your internet connection and try again.");
            regButton.disabled = false;
        }
    });
}



// ----- Dashboard: time-based greeting and the student's real name -----
const greetingEl = document.getElementById("greeting");
const nameEl = document.getElementById("studentName");

if (greetingEl && nameEl) {
    const hour = new Date().getHours();
    let word = "Good Evening";
    if (hour < 12) {
        word = "Good Morning";
    } else if (hour < 17) {
        word = "Good Afternoon";
    }
    greetingEl.textContent = word + ",";

    // Ask the database for this student's name (Row Level Security returns only their own row)
    db.from("students").select("full_name").maybeSingle().then(function (result) {
        if (result.data && result.data.full_name) {
            nameEl.textContent = result.data.full_name.split(" ")[0];
        } else {
            nameEl.textContent = "Student";
        }
    });
}

// ----- Log out button -----
const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn) {
    logoutBtn.addEventListener("click", async function () {
        await db.auth.signOut();
        localStorage.removeItem("tempStudentName");
        window.location.href = "index.html";
    });
}

// ----- Add Results page: save to Supabase -----
const resultsForm = document.getElementById("resultsForm");

if (resultsForm) {
    const rowsBox = document.getElementById("subjectRows");
    const rowTemplate = document.getElementById("rowTemplate");
    const addRowBtn = document.getElementById("addRowBtn");
    const message = document.getElementById("formMessage");
    const examDate = document.getElementById("examDate");
    const saveButton = resultsForm.querySelector("button[type='submit']");

    let mySubjects = [];          // this student's chosen subjects: { id, name }

    // Default the date to today (local time)
    const now = new Date();
    examDate.value =
        now.getFullYear() + "-" +
        String(now.getMonth() + 1).padStart(2, "0") + "-" +
        String(now.getDate()).padStart(2, "0");

    function showMessage(text, isOk) {
        message.textContent = text;
        message.classList.toggle("ok", Boolean(isOk));
    }

    // Put this student's subjects into a dropdown
    function fillSelect(select) {
        mySubjects.forEach(function (s) {
            const option = document.createElement("option");
            option.value = String(s.id);
            option.textContent = s.name;
            select.appendChild(option);
        });
    }

    // Hide the remove button when only one row is left
    function updateRemoveButtons() {
        const rows = rowsBox.querySelectorAll(".mark-row");
        rows.forEach(function (row) {
            row.querySelector(".remove-row").classList.toggle("hidden", rows.length === 1);
        });
    }

    function addRow() {
        rowsBox.appendChild(rowTemplate.content.cloneNode(true));
        fillSelect(rowsBox.lastElementChild.querySelector(".subject-select"));
        updateRemoveButtons();
    }

    // Load the student's chosen subjects, then show the first row
    async function start() {
        const result = await db
            .from("student_subjects")
            .select("subjects(id, name, sort_order, student_id)");

        if (result.error) {
            showMessage("Could not load your subjects. Please refresh the page.");
            saveButton.disabled = true;
            return;
        }

        mySubjects = result.data
            .map(function (r) { return r.subjects; })
            .filter(function (s) { return s; })
            .sort(function (a, b) {
                const aOwn = a.student_id === null ? 0 : 1;
                const bOwn = b.student_id === null ? 0 : 1;
                if (aOwn !== bOwn) return aOwn - bOwn;
                if (aOwn === 0) return a.sort_order - b.sort_order;
                return a.name.localeCompare(b.name);
            });

        if (mySubjects.length === 0) {
            showMessage("You have not chosen any subjects yet. Go back and choose your subjects first.");
            saveButton.disabled = true;
            addRowBtn.disabled = true;
            return;
        }

        addRow();
    }

    addRowBtn.addEventListener("click", addRow);

    // Remove a row
    rowsBox.addEventListener("click", function (event) {
        const btn = event.target.closest(".remove-row");
        if (btn) {
            btn.closest(".mark-row").remove();
            updateRemoveButtons();
        }
    });

    // Clear the error look when the student edits something
    resultsForm.addEventListener("input", function () {
        showMessage("");
        rowsBox.querySelectorAll(".has-error").forEach(function (row) {
            row.classList.remove("has-error");
        });
    });

    // Check everything, then save
    resultsForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        showMessage("");

        const examName = document.getElementById("examName").value.trim();
        if (examName === "") {
            showMessage("Please enter the exam name.");
            return;
        }
        if (examName.length > 100) {
            showMessage("The exam name is too long (100 letters at most).");
            return;
        }
        if (examDate.value === "") {
            showMessage("Please choose the exam date.");
            return;
        }

        const rows = rowsBox.querySelectorAll(".mark-row");
        const usedIds = [];
        const payload = [];

        for (const row of rows) {
            const select = row.querySelector(".subject-select");
            const subjectId = select.value;
            const subject = subjectId === "" ? "" : select.selectedOptions[0].textContent;
            const obtainedText = row.querySelector(".obtained").value;
            const maximumText = row.querySelector(".maximum").value;
            const obtained = parseFloat(obtainedText);
            const maximum = parseFloat(maximumText);

            let problem = "";
            if (subjectId === "") {
                problem = "Please choose a subject for every row.";
            } else if (usedIds.includes(subjectId)) {
                problem = subject + " is added twice. Use each subject once.";
            } else if (obtainedText === "" || isNaN(obtained) || obtained < 0) {
                problem = "Enter valid marks for " + subject + ".";
            } else if (maximumText === "" || isNaN(maximum) || maximum <= 0) {
                problem = "Maximum marks for " + subject + " must be above 0.";
            } else if (obtained > maximum) {
                problem = "Marks for " + subject + " cannot be more than the maximum.";
            } else if (maximum > 9999) {
                problem = "Maximum marks for " + subject + " is too large.";
            }

            if (problem !== "") {
                row.classList.add("has-error");
                showMessage(problem);
                return;
            }
            usedIds.push(subjectId);
            payload.push({
                subject_id: Number(subjectId),
                marks_obtained: obtained,
                maximum_marks: maximum
            });
        }

        // Save everything in one go (all or nothing)
        saveButton.disabled = true;
        showMessage("Saving...", true);

        const result = await db.rpc("save_exam", {
            p_exam_name: examName,
            p_exam_date: examDate.value,
            p_results: payload
        });

        if (result.error) {
            showMessage("Could not save your results. Please try again.");
            saveButton.disabled = false;
            return;
        }

        showMessage("Saved! Taking you back to the dashboard...", true);
        setTimeout(function () {
            window.location.href = "dashboard.html";
        }, 900);
    });

    start();
}

// ----- View Results page: shows this student's real saved exams -----
const resultsApp = document.getElementById("resultsApp");

if (resultsApp) {

    let exams = [];          // each: { name, date, marks: { subject: [obtained, maximum] } }
    let subjectOrder = [];   // subject names in display order

    // ----- Helpers -----
    function gradeFor(percent) {
        if (percent >= 90) return "A+";
        if (percent >= 80) return "A";
        if (percent >= 70) return "B+";
        if (percent >= 60) return "B";
        if (percent >= 50) return "C";
        if (percent >= 35) return "D";
        return "F";
    }

    function round1(n) {
        return Math.round(n * 10) / 10;
    }

    function formatDate(isoDate) {
        const d = new Date(isoDate + "T00:00:00");
        return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    }

    // Build an element safely (textContent never runs HTML)
    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function examSummary(exam) {
        let obtained = 0;
        let maximum = 0;
        const subjects = Object.keys(exam.marks);
        subjects.forEach(function (s) {
            obtained += exam.marks[s][0];
            maximum += exam.marks[s][1];
        });
        return {
            obtained: round1(obtained),
            maximum: round1(maximum),
            percent: maximum > 0 ? (obtained / maximum) * 100 : 0,
            average: subjects.length > 0 ? obtained / subjects.length : 0
        };
    }

    // ----- Tab 1: Exams -----
    function renderExams(box) {
        if (exams.length === 0) {
            box.appendChild(make("p", "empty-text", "No exams yet. Add your first result from the dashboard!"));
            return;
        }

        exams.forEach(function (exam) {
            const sum = examSummary(exam);

            const card = make("details", "exam-card");
            const head = make("summary", "exam-summary");

            const info = make("div", "exam-info");
            info.appendChild(make("strong", "", exam.name));
            info.appendChild(make("span", "", formatDate(exam.date)));

            const score = make("div", "exam-score");
            score.appendChild(make("span", "", round1(sum.percent) + "%"));
            score.appendChild(make("span", "grade", gradeFor(sum.percent)));

            head.appendChild(info);
            head.appendChild(score);
            card.appendChild(head);

            const body = make("div", "exam-body");
            const table = make("table", "exam-table");

            const headRow = make("tr");
            ["Subject", "Marks", "Max"].forEach(function (t) {
                headRow.appendChild(make("th", "", t));
            });
            table.appendChild(headRow);

            Object.keys(exam.marks).forEach(function (subject) {
                const row = make("tr");
                row.appendChild(make("td", "", subject));
                row.appendChild(make("td", "", String(exam.marks[subject][0])));
                row.appendChild(make("td", "", String(exam.marks[subject][1])));
                table.appendChild(row);
            });
            body.appendChild(table);

            const totals = make("div", "exam-totals");
            [
                [sum.obtained + " / " + sum.maximum, "Total"],
                [round1(sum.average), "Average marks"],
                [round1(sum.percent) + "%", "Percentage"]
            ].forEach(function (pair) {
                const cell = make("div");
                cell.appendChild(make("strong", "", String(pair[0])));
                cell.appendChild(make("span", "", pair[1]));
                totals.appendChild(cell);
            });
            body.appendChild(totals);

            // Delete button (two taps: ask, then confirm)
            const actions = make("div", "exam-actions");
            const delBtn = make("button", "delete-btn", "Delete exam");
            delBtn.type = "button";
            let resetTimer = null;

            delBtn.addEventListener("click", async function () {
                if (!delBtn.classList.contains("armed")) {
                    delBtn.classList.add("armed");
                    delBtn.textContent = "Tap again to confirm";
                    resetTimer = setTimeout(function () {
                        delBtn.classList.remove("armed");
                        delBtn.textContent = "Delete exam";
                    }, 4000);
                    return;
                }

                clearTimeout(resetTimer);
                delBtn.disabled = true;
                delBtn.textContent = "Deleting...";

                const result = await db.from("exams").delete().eq("id", exam.id);
                if (result.error) {
                    delBtn.disabled = false;
                    delBtn.classList.remove("armed");
                    delBtn.textContent = "Could not delete. Try again";
                    return;
                }
                loadResults();     // redraw everything without the deleted exam
            });

            actions.appendChild(delBtn);
            body.appendChild(actions);

            card.appendChild(body);
            box.appendChild(card);
        });
    }

    // ----- Tab 2: Subjects -----
    function renderSubjects(box) {
        const totals = {};   // subject -> { obtained, maximum, count }
        exams.forEach(function (exam) {
            Object.keys(exam.marks).forEach(function (s) {
                if (!totals[s]) totals[s] = { obtained: 0, maximum: 0, count: 0 };
                totals[s].obtained += exam.marks[s][0];
                totals[s].maximum += exam.marks[s][1];
                totals[s].count += 1;
            });
        });

        const names = subjectOrder.filter(function (s) { return totals[s]; });
        if (names.length === 0) {
            box.appendChild(make("p", "empty-text", "No subject marks yet."));
            return;
        }

        names.forEach(function (s) {
            const percent = (totals[s].obtained / totals[s].maximum) * 100;

            const card = make("div", "subject-stat");
            const top = make("div", "subject-stat-top");
            top.appendChild(make("span", "", s));
            const right = make("div", "exam-score");
            right.appendChild(make("span", "", round1(percent) + "%"));
            right.appendChild(make("span", "grade", gradeFor(percent)));
            top.appendChild(right);
            card.appendChild(top);

            const bar = make("div", "bar");
            const fill = make("div", "bar-fill");
            fill.style.width = Math.min(100, percent) + "%";
            bar.appendChild(fill);
            card.appendChild(bar);

            card.appendChild(make("small", "", "Average over " + totals[s].count + " exam(s)"));
            box.appendChild(card);
        });
    }

    // ----- Tab 3: Sheet (spreadsheet style) -----
    function renderSheet(box) {
        if (exams.length === 0) {
            box.appendChild(make("p", "empty-text", "No exams yet."));
            return;
        }

        const used = subjectOrder.filter(function (s) {
            return exams.some(function (exam) { return exam.marks[s]; });
        });

        const wrap = make("div", "table-wrap");
        const table = make("table", "sheet-table");

        const headRow = make("tr");
        ["Exam"].concat(used, ["Total", "%", "Grade"]).forEach(function (t) {
            headRow.appendChild(make("th", "", t));
        });
        table.appendChild(headRow);

        exams.forEach(function (exam) {
            const sum = examSummary(exam);
            const row = make("tr");
            row.appendChild(make("td", "", exam.name));
            used.forEach(function (s) {
                const m = exam.marks[s];
                row.appendChild(make("td", "", m ? m[0] + "/" + m[1] : "-"));
            });
            row.appendChild(make("td", "", sum.obtained + "/" + sum.maximum));
            row.appendChild(make("td", "", round1(sum.percent) + "%"));
            row.appendChild(make("td", "", gradeFor(sum.percent)));
            table.appendChild(row);
        });

        wrap.appendChild(table);
        box.appendChild(wrap);
    }

    // ----- Overall average (average of each exam's percentage) -----
    function renderOverall() {
        if (exams.length === 0) {
            document.getElementById("overallAvg").textContent = "-";
            document.getElementById("overallGrade").textContent = "-";
            return;
        }
        let totalPercent = 0;
        exams.forEach(function (exam) {
            totalPercent += examSummary(exam).percent;
        });
        const avg = totalPercent / exams.length;
        document.getElementById("overallAvg").textContent = round1(avg) + "%";
        document.getElementById("overallGrade").textContent = gradeFor(avg);
    }

    // ----- Load from the database, then draw everything -----
    async function loadResults() {
        const examsBox = document.getElementById("tab-exams");
        const subjectsBox = document.getElementById("tab-subjects");
        const sheetBox = document.getElementById("tab-sheet");
		subjectsBox.textContent = "";
        sheetBox.textContent = "";
        examsBox.textContent = "";
        examsBox.appendChild(make("p", "empty-text", "Loading your results..."));

        // Row Level Security makes sure only THIS student's exams come back
        const result = await db
            .from("exams")
            .select("id, exam_name, exam_date, exam_results(marks_obtained, maximum_marks, subjects(name, student_id, sort_order))")
            .order("exam_date", { ascending: false })
            .order("created_at", { ascending: false });

        examsBox.textContent = "";

        if (result.error) {
            examsBox.appendChild(make("p", "empty-text", "Could not load your results. Please refresh the page."));
            return;
        }

        const known = {};   // subject name -> { own, sort }
        exams = result.data.map(function (e) {
            const marks = {};
            e.exam_results.forEach(function (r) {
                const s = r.subjects;
                if (!s) return;
                marks[s.name] = [Number(r.marks_obtained), Number(r.maximum_marks)];
                known[s.name] = { own: s.student_id !== null, sort: s.sort_order };
            });
            return { id: e.id, name: e.exam_name, date: e.exam_date, marks: marks };
        });

        // Shared subjects first (set order), then the student's own, A to Z
        subjectOrder = Object.keys(known).sort(function (a, b) {
            if (known[a].own !== known[b].own) return known[a].own ? 1 : -1;
            if (!known[a].own) return known[a].sort - known[b].sort;
            return a.localeCompare(b);
        });

        renderExams(examsBox);
        renderSubjects(subjectsBox);
        renderSheet(sheetBox);
        renderOverall();
    }

    loadResults();

    // ----- Tab switching: tap OR hold and slide the pill (iOS style) -----
    const tabsBar = document.getElementById("tabs");
    const thumb = document.getElementById("tabThumb");
    const tabButtons = Array.from(tabsBar.querySelectorAll(".tab"));
    let current = 0;
    let dragging = false;
    let moved = false;
    let suppressClick = false;
    let grabOffset = 0;
    let startX = 0;

    function selectTab(index) {
        current = index;
        tabButtons.forEach(function (b, i) {
            b.classList.toggle("active", i === index);
        });
        document.querySelectorAll(".tab-panel").forEach(function (panel) {
            panel.hidden = true;
        });
        document.getElementById("tab-" + tabButtons[index].dataset.tab).hidden = false;
    }

    function snapThumb() {
        const t = tabButtons[current];
        thumb.style.width = t.offsetWidth + "px";
        thumb.style.transform = "translateX(" + t.offsetLeft + "px)";
    }

    tabButtons.forEach(function (button, index) {
        button.addEventListener("click", function () {
            if (suppressClick) return;
            selectTab(index);
            snapThumb();
        });
    });

    tabsBar.addEventListener("pointerdown", function (e) {
        const rect = thumb.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right) return;

        dragging = true;
        moved = false;
        startX = e.clientX;
        grabOffset = e.clientX - rect.left;
        tabsBar.setPointerCapture(e.pointerId);
        thumb.classList.add("holding", "dragging");
    });

    tabsBar.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        if (Math.abs(e.clientX - startX) > 3) moved = true;

        const barLeft = tabsBar.getBoundingClientRect().left;
        const minX = tabButtons[0].offsetLeft;
        const maxX = tabButtons[tabButtons.length - 1].offsetLeft;
        let x = e.clientX - barLeft - grabOffset;
        x = Math.max(minX, Math.min(maxX, x));
        thumb.style.transform = "translateX(" + x + "px)";

        const center = x + thumb.offsetWidth / 2;
        let nearest = 0;
        let best = Infinity;
        tabButtons.forEach(function (b, i) {
            const d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - center);
            if (d < best) { best = d; nearest = i; }
        });
        if (nearest !== current) selectTab(nearest);
    });

    function endDrag() {
        if (!dragging) return;
        dragging = false;
        thumb.classList.remove("holding", "dragging");
        snapThumb();
        if (moved) {
            suppressClick = true;
            setTimeout(function () { suppressClick = false; }, 0);
        }
    }
    tabsBar.addEventListener("pointerup", endDrag);
    tabsBar.addEventListener("pointercancel", endDrag);

    window.addEventListener("resize", snapThumb);
    snapThumb();
}

// ----- Protected pages: show only to logged-in students -----
if (document.body.dataset.protected === "true") {
    db.auth.getSession().then(function (result) {
        if (result.data && result.data.session) {
            document.body.classList.add("ready");
        } else {
            window.location.replace("index.html");
        }
    }).catch(function () {
        window.location.replace("index.html");
    });
}

// ----- Login page -----
const loginForm = document.getElementById("loginForm");
if (loginForm) {
    const loginMessage = document.getElementById("formMessage");
    const loginButton = loginForm.querySelector("button[type='submit']");

    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        loginMessage.textContent = "";

        const rollNumber = document.getElementById("rollNumber").value.trim();
        const dob = document.getElementById("dob").value;
        const pin = document.getElementById("pin").value;

        if (!/^[0-9]{6}$/.test(pin)) {
            loginMessage.textContent = "Your PIN must be exactly 6 digits.";
            return;
        }

        loginButton.disabled = true;
        loginMessage.textContent = "Logging in...";

        try {
            const email = await makeLoginEmail(rollNumber, dob);
            const result = await db.auth.signInWithPassword({
                email: email,
                password: makePassword(pin, dob)
            });

            if (result.error) {
                if (result.error.status === 429) {
                    loginMessage.textContent = "Too many attempts. Please wait a few minutes and try again.";
                } else {
                    // Same message for every wrong detail, so nobody can guess which part was right
                    loginMessage.textContent = "Roll number, date of birth or PIN is incorrect.";
                }
                loginButton.disabled = false;
                return;
            }

            window.location.href = await nextPageAfterLogin();

        } catch (problem) {
            loginMessage.textContent = "Something went wrong. Check your internet connection and try again.";
            loginButton.disabled = false;
        }
    });
}


// ----- Subjects page: load from, and save to, Supabase -----
const subjectsForm = document.getElementById("subjectsForm");
if (subjectsForm) {
    const subjectList = document.getElementById("subjectList");
    const customInput = document.getElementById("customSubject");
    const addCustomBtn = document.getElementById("addCustomBtn");
    const customMessage = document.getElementById("customMessage");
    const saveMessage = document.getElementById("formMessage");
    const saveButton = subjectsForm.querySelector("button[type='submit']");

    let studentId = null;
    let savedIds = new Set();      // subject ids already saved for this student

    function showText(el, text, isOk) {
        el.textContent = text;
        el.classList.toggle("ok", Boolean(isOk));
    }

    // Build one subject card (textContent keeps typed names safe)
    function buildCard(subject, checked) {
        const card = document.createElement("label");
        card.className = "subject-card";

        const box = document.createElement("input");
        box.type = "checkbox";
        box.name = "subject";
        box.value = String(subject.id);
        box.checked = checked;

        const check = document.createElement("span");
        check.className = "check";
        check.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
            'stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M5 12l5 5 9-10"/></svg>';

        const label = document.createElement("span");
        label.className = "subject-name";
        label.textContent = subject.name;

        card.appendChild(box);
        card.appendChild(check);
        card.appendChild(label);
        return card;
    }

    // Load subjects + this student's saved choices
    async function loadSubjects() {
        const session = await db.auth.getSession();
        if (!session.data.session) return;        // page protection sends them to login
        studentId = session.data.session.user.id;

        const subjectsResult = await db
            .from("subjects")
            .select("id, name, student_id, sort_order")
            .eq("is_active", true);
        const chosenResult = await db
            .from("student_subjects")
            .select("subject_id");

        if (subjectsResult.error || chosenResult.error) {
            subjectList.textContent = "";
            const p = document.createElement("p");
            p.className = "empty-text";
            p.textContent = "Could not load your subjects. Please refresh the page.";
            subjectList.appendChild(p);
            return;
        }

        savedIds = new Set(chosenResult.data.map(function (r) { return r.subject_id; }));

        // Shared subjects first (in order), then the student's own, A to Z
        const shared = subjectsResult.data
            .filter(function (s) { return s.student_id === null; })
            .sort(function (a, b) { return a.sort_order - b.sort_order; });
        const own = subjectsResult.data
            .filter(function (s) { return s.student_id !== null; })
            .sort(function (a, b) { return a.name.localeCompare(b.name); });

        subjectList.textContent = "";
        shared.concat(own).forEach(function (s) {
            subjectList.appendChild(buildCard(s, savedIds.has(s.id)));
        });
    }

    // Add a custom subject (private to this student)
    async function addCustomSubject() {
        const name = customInput.value.trim().replace(/\s+/g, " ");
        showText(customMessage, "");

        if (name === "") {
            showText(customMessage, "Type a subject name first.");
            return;
        }
        if (!studentId) return;

        const existing = Array.from(subjectList.querySelectorAll(".subject-name"))
            .map(function (s) { return s.textContent.trim().toLowerCase(); });
        if (existing.includes(name.toLowerCase())) {
            showText(customMessage, name + " is already in the list.");
            return;
        }

        addCustomBtn.disabled = true;
        const result = await db
            .from("subjects")
            .insert({ name: name, student_id: studentId })
            .select("id, name, student_id")
            .single();
        addCustomBtn.disabled = false;

        if (result.error) {
            if (result.error.code === "23505") {
                showText(customMessage, name + " is already in your list.");
            } else if (result.error.code === "P0001") {
                showText(customMessage, result.error.message);   // our own friendly rule messages
            } else {
                showText(customMessage, "Could not add the subject. Please try again.");
            }
            return;
        }

        subjectList.appendChild(buildCard(result.data, true));
        customInput.value = "";
        showText(customMessage, name + " added.", true);
    }

    addCustomBtn.addEventListener("click", addCustomSubject);
    customInput.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
            event.preventDefault();
            addCustomSubject();
        }
    });

    // Save the selection
    subjectsForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        showText(saveMessage, "");

        const chosen = Array.from(subjectList.querySelectorAll("input:checked"))
            .map(function (box) { return Number(box.value); });

        if (chosen.length === 0) {
            showText(saveMessage, "Please choose at least one subject.");
            return;
        }
        if (!studentId) return;

        const toAdd = chosen.filter(function (id) { return !savedIds.has(id); });
        const toRemove = Array.from(savedIds).filter(function (id) { return !chosen.includes(id); });

        saveButton.disabled = true;
        showText(saveMessage, "Saving...", true);

        if (toAdd.length > 0) {
            const rows = toAdd.map(function (id) {
                return { student_id: studentId, subject_id: id };
            });
            const addResult = await db.from("student_subjects").insert(rows);
            if (addResult.error) {
                showText(saveMessage, "Could not save your subjects. Please try again.");
                saveButton.disabled = false;
                return;
            }
        }

        if (toRemove.length > 0) {
            const removeResult = await db
                .from("student_subjects")
                .delete()
                .in("subject_id", toRemove);
            if (removeResult.error) {
                showText(saveMessage, "Could not update your subjects. Please try again.");
                saveButton.disabled = false;
                return;
            }
        }

        window.location.href = "dashboard.html";
    });

    loadSubjects();
}


// ----- Dashboard: real Quick Summary -----
const statExamsEl = document.getElementById("statExams");
if (statExamsEl) {
    const statSubjectsEl = document.getElementById("statSubjects");
    const statAverageEl = document.getElementById("statAverage");

    statSubjectsEl.textContent = "-";
    statExamsEl.textContent = "-";
    statAverageEl.textContent = "-";

    async function loadSummary() {
        const subjectsResult = await db
            .from("student_subjects")
            .select("subject_id", { count: "exact", head: true });
        if (!subjectsResult.error) {
            statSubjectsEl.textContent = String(subjectsResult.count);
        }

        const examsResult = await db
            .from("exams")
            .select("id, exam_results(marks_obtained, maximum_marks)");
        if (examsResult.error) return;

        statExamsEl.textContent = String(examsResult.data.length);

        let totalPercent = 0;
        let counted = 0;
        examsResult.data.forEach(function (exam) {
            let obtained = 0;
            let maximum = 0;
            exam.exam_results.forEach(function (r) {
                obtained += Number(r.marks_obtained);
                maximum += Number(r.maximum_marks);
            });
            if (maximum > 0) {
                totalPercent += (obtained / maximum) * 100;
                counted += 1;
            }
        });

        if (counted > 0) {
            statAverageEl.textContent = (Math.round((totalPercent / counted) * 10) / 10) + "%";
        }
    }

    loadSummary();
}


// ----- Dashboard: slide-in menu -----
const menuBtn = document.getElementById("menuBtn");
if (menuBtn) {
    const menuPanel = document.getElementById("menuPanel");
    const menuOverlay = document.getElementById("menuOverlay");
    const menuClose = document.getElementById("menuClose");
    const menuLogout = document.getElementById("menuLogout");
    const menuName = document.getElementById("menuName");
    const menuAvatar = document.getElementById("menuAvatar");

    function openMenu() {
        menuPanel.classList.add("open");
        menuOverlay.classList.add("show");
        document.body.classList.add("menu-open");
        menuPanel.setAttribute("aria-hidden", "false");
        menuBtn.setAttribute("aria-expanded", "true");
        menuClose.focus();
    }

    function closeMenu() {
        menuPanel.classList.remove("open");
        menuOverlay.classList.remove("show");
        document.body.classList.remove("menu-open");
        menuPanel.setAttribute("aria-hidden", "true");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.focus();
    }

    menuBtn.addEventListener("click", openMenu);
    menuClose.addEventListener("click", closeMenu);
    menuOverlay.addEventListener("click", closeMenu);

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && menuPanel.classList.contains("open")) {
            closeMenu();
        }
    });

    // Tapping "Dashboard" while already on the dashboard just closes the menu
    menuPanel.querySelector(".menu-item.current").addEventListener("click", function (event) {
        event.preventDefault();
        closeMenu();
    });

    menuLogout.addEventListener("click", async function () {
        await db.auth.signOut();
        localStorage.removeItem("tempStudentName");
        window.location.href = "index.html";
    });

    // Show the student's real name in the menu
    db.from("students").select("full_name").maybeSingle().then(function (result) {
        if (result.data && result.data.full_name) {
            const name = result.data.full_name;
            menuName.textContent = name;
            menuAvatar.textContent = name.trim().charAt(0).toUpperCase();
        }
    });
}
