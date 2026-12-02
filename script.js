const roleCards = document.querySelectorAll(".role-card");
const continueButton = document.querySelector("#continue-button");
const roleGate = document.querySelector("#role-gate");
const demoApp = document.querySelector("#demo-app");
const appContent = document.querySelector("#app-content");
const appNav = document.querySelector("#app-nav");
const toast = document.querySelector("#toast");

const state = {
    role: "",
    view: "overview",
    openReportId: "",
    teacherClassFormOpen: false,
    teacherWorkFormOpen: false,
    student: {
        name: "Alex Rivera",
        className: "Sampaguita",
        grade: "Grade 8",
        teacher: "Ms. Elena Cruz",
        subjects: ["Mathematics", "Science", "Filipino", "Araling Panlipunan"],
        classmates: ["Mia Santos", "Leo Reyes", "Ava Dela Cruz", "Noah Garcia"],
        classworks: [
            {
                id: "math-practice",
                title: "Fractions practice",
                subject: "Mathematics",
                due: "2026-12-05",
                maxScore: 20,
                passingScore: 10,
                reportedScore: 8,
                officialScore: null,
                note: "",
                reviewMessage: ""
            },
            {
                id: "science-observation",
                title: "Plant observation journal",
                subject: "Science",
                due: "2026-12-07",
                maxScore: 20,
                passingScore: 12,
                reportedScore: 17,
                officialScore: 18,
                note: "I checked my answers against the activity sheet.",
                reviewMessage: ""
            },
            {
                id: "ap-timeline",
                title: "Community timeline",
                subject: "Araling Panlipunan",
                due: "2026-12-08",
                maxScore: 20,
                passingScore: 12,
                reportedScore: 16,
                officialScore: 11,
                note: "",
                reviewMessage: "Please review your reported score against the returned activity.",
                reviewRequested: true
            },
            {
                id: "filipino-reflection",
                title: "Reading reflection",
                subject: "Filipino",
                due: "2026-12-10",
                maxScore: 10,
                passingScore: 6,
                reportedScore: null,
                officialScore: null,
                note: "",
                reviewMessage: ""
            }
        ]
    },
    teacher: {
        name: "Jordan Lee",
        classes: [],
        classworks: []
    }
};

let selectedRole = "";
let toastTimer;

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
})[character]);

const formatDate = (dateValue) => {
    if (!dateValue) {
        return "No due date";
    }

    return new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric"
    }).format(new Date(`${dateValue}T12:00:00`));
};

const isPassing = (score, passingScore) => Number(score) >= Number(passingScore);

function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        toast.hidden = true;
    }, 3200);
}

function setSelectedRole(card) {
    selectedRole = card.dataset.role;
    roleCards.forEach((option) => {
        option.setAttribute("aria-pressed", String(option === card));
    });
    continueButton.disabled = false;
}

function startPreview() {
    if (!selectedRole) {
        return;
    }

    state.role = selectedRole;
    state.view = "overview";
    state.openReportId = "";
    document.body.classList.add("showing-demo");
    roleGate.hidden = true;
    demoApp.hidden = false;
    renderApp();
    appContent.focus();
}

function renderApp() {
    const isStudent = state.role === "student";
    const name = isStudent ? state.student.name : state.teacher.name;
    const initial = name.charAt(0).toUpperCase();
    const navItems = isStudent
        ? [["overview", "Overview"], ["class", "My class"], ["classwork", "Classwork"]]
        : [["overview", "Overview"], ["classes", "Classes"], ["classwork", "Classwork"], ["scorebook", "Scorebook"]];

    document.querySelector("#account-avatar").textContent = initial;
    document.querySelector("#account-name").textContent = `${name} · ${isStudent ? "Student" : "Teacher"} demo`;
    appNav.innerHTML = navItems.map(([view, label]) => `
        <button class="nav-button${state.view === view ? " is-active" : ""}" type="button" data-view="${view}" aria-current="${state.view === view ? "page" : "false"}">
            ${label}
        </button>
    `).join("");

    if (isStudent) {
        renderStudentView();
    } else {
        renderTeacherView();
    }
}

function renderStudentView() {
    if (state.view === "class") {
        appContent.innerHTML = renderStudentClass();
        return;
    }

    if (state.view === "classwork") {
        appContent.innerHTML = `
            <section class="page-heading">
                <p class="eyebrow">YOUR LEARNING</p>
                <h1>Classwork</h1>
                <p>Keep track of your activities and the scores recorded for you.</p>
            </section>
            ${renderStudentWorkList()}
        `;
        return;
    }

    appContent.innerHTML = renderStudentOverview();
}

function renderStudentOverview() {
    const missingCount = state.student.classworks.filter((item) => item.reportedScore === null && item.officialScore === null).length;
    const reviewCount = state.student.classworks.filter((item) => item.reviewRequested).length;

    return `
        <section class="dashboard-welcome">
            <div>
                <p class="eyebrow">STUDENT DASHBOARD</p>
                <h1>Good day, ${escapeHtml(state.student.name.split(" ")[0])} <span aria-hidden="true">✳</span></h1>
                <p>Here’s what’s happening with your classwork.</p>
            </div>
            <button class="outline-button" type="button" data-view="class">View my class <span aria-hidden="true">→</span></button>
        </section>
        <section class="stat-grid" aria-label="Classwork summary">
            <article class="stat-card">
                <span class="stat-icon stat-icon-green" aria-hidden="true">▤</span>
                <span class="stat-label">My class</span>
                <strong>${escapeHtml(state.student.grade)} · ${escapeHtml(state.student.className)}</strong>
            </article>
            <article class="stat-card">
                <span class="stat-icon stat-icon-amber" aria-hidden="true">◷</span>
                <span class="stat-label">Missing scores</span>
                <strong>${missingCount} <small>${missingCount === 1 ? "activity" : "activities"}</small></strong>
            </article>
            <article class="stat-card">
                <span class="stat-icon stat-icon-lilac" aria-hidden="true">✉</span>
                <span class="stat-label">Review requests</span>
                <strong>${reviewCount} <small>to check</small></strong>
            </article>
        </section>
        <div class="content-grid">
            <section class="surface-card work-section">
                <div class="section-title-row">
                    <div><p class="eyebrow">STAY ON TRACK</p><h2>Recent classwork</h2></div>
                    <button class="text-button" type="button" data-view="classwork">See all <span aria-hidden="true">→</span></button>
                </div>
                ${renderStudentWorkList(true)}
            </section>
            <aside class="surface-card class-summary">
                <p class="eyebrow">YOUR CLASS</p>
                <h2>${escapeHtml(state.student.grade)}<br>${escapeHtml(state.student.className)}</h2>
                <p class="muted-copy">Your adviser</p>
                <p class="teacher-name"><span class="avatar-small">E</span>${escapeHtml(state.student.teacher)}</p>
                <div class="subject-list">
                    <span class="muted-copy">Subjects</span>
                    <div>${state.student.subjects.map((subject) => `<span class="subject-chip">${escapeHtml(subject)}</span>`).join("")}</div>
                </div>
                <button class="outline-button full-width" type="button" data-view="class">Class details <span aria-hidden="true">→</span></button>
            </aside>
        </div>
    `;
}

function renderStudentClass() {
    return `
        <section class="page-heading">
            <p class="eyebrow">YOUR CLASS</p>
            <h1>${escapeHtml(state.student.grade)} · ${escapeHtml(state.student.className)}</h1>
            <p>Class details, subjects, classmates, and teachers.</p>
        </section>
        <div class="class-detail-grid">
            <section class="surface-card">
                <p class="eyebrow">SUBJECTS</p>
                <h2>What we're learning</h2>
                <div class="subject-list large-subject-list">
                    <div>${state.student.subjects.map((subject) => `<span class="subject-chip">${escapeHtml(subject)}</span>`).join("")}</div>
                </div>
            </section>
            <section class="surface-card">
                <p class="eyebrow">TEACHER</p>
                <h2>Your adviser</h2>
                <p class="person-row"><span class="avatar-small">E</span>${escapeHtml(state.student.teacher)}</p>
                <p class="helper-text">Your class teacher helps organize learning for this section.</p>
            </section>
            <section class="surface-card roster-card">
                <p class="eyebrow">CLASSMATES</p>
                <h2>People in your class</h2>
                <p class="helper-text">Names only are shown here. Classmates' scores are private.</p>
                <ul class="classmate-list">${state.student.classmates.map((name) => `<li><span class="avatar-small">${escapeHtml(name.charAt(0))}</span>${escapeHtml(name)}</li>`).join("")}</ul>
            </section>
        </div>
    `;
}

function renderStudentWorkList(compact) {
    const items = state.student.classworks;
    const shownItems = compact ? items.slice(0, 3) : items;

    if (shownItems.length === 0) {
        return `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✳</span><h3>No classwork yet</h3><p>Your teacher's activities will appear here.</p></div>`;
    }

    return `<div class="work-list">${shownItems.map((item) => renderStudentWorkCard(item)).join("")}</div>`;
}

function renderStudentWorkCard(item) {
    const hasReport = item.reportedScore !== null;
    const hasOfficial = item.officialScore !== null;
    const scoreRows = [];

    if (hasReport) {
        scoreRows.push(renderScoreRow("Your reported score", item.reportedScore, item));
    }
    if (hasOfficial) {
        scoreRows.push(renderScoreRow("Teacher's official score", item.officialScore, item));
    }

    const noScores = !hasReport && !hasOfficial;
    const reportForm = state.openReportId === item.id ? renderReportForm(item) : "";

    return `
        <article class="work-card">
            <div class="work-card-top">
                <div>
                    <span class="subject-label">${escapeHtml(item.subject)}</span>
                    <h3>${escapeHtml(item.title)}</h3>
                </div>
                <span class="due-label">Due ${escapeHtml(formatDate(item.due))}</span>
            </div>
            <div class="work-meta"><span>Max ${escapeHtml(item.maxScore)} points</span><span>Passing: ${escapeHtml(item.passingScore)}</span></div>
            <div class="score-rows">
                ${noScores ? `<span class="status-pill status-missing">Missing</span>` : scoreRows.join("")}
            </div>
            ${item.reviewRequested ? `<div class="review-request"><strong>Review requested</strong><span>${escapeHtml(item.reviewMessage || "Please check your reported score.")}</span></div>` : ""}
            ${item.note ? `<p class="student-note"><strong>Your note:</strong> ${escapeHtml(item.note)}</p>` : ""}
            <div class="work-card-actions">
                <button class="small-button" type="button" data-action="report-score" data-id="${escapeHtml(item.id)}">${hasReport ? "Update my report" : "Enter my score"}</button>
                ${hasOfficial ? `<span class="teacher-record-note">Official score stays separate</span>` : ""}
            </div>
            ${reportForm}
        </article>
    `;
}

function renderScoreRow(label, score, item) {
    const passing = isPassing(score, item.passingScore);
    return `
        <div class="score-row">
            <span>${label}</span>
            <strong>${escapeHtml(score)}<small> / ${escapeHtml(item.maxScore)}</small></strong>
            <span class="status-pill ${passing ? "status-passing" : "status-below"}">${passing ? "Passing" : "Below passing"}</span>
        </div>
    `;
}

function renderReportForm(item) {
    return `
        <form class="inline-form score-entry-form" data-form="report-score" data-id="${escapeHtml(item.id)}" novalidate>
            <div class="form-heading"><strong>Your reported score</strong><span>This won't change the teacher's official score.</span></div>
            <div class="form-row">
                <label>Score (0–${escapeHtml(item.maxScore)})
                    <input name="score" type="number" inputmode="decimal" step="any" autocomplete="off" aria-describedby="score-error-${escapeHtml(item.id)}" value="${item.reportedScore === null ? "" : escapeHtml(item.reportedScore)}">
                </label>
                <label class="note-field">Optional note
                    <input name="note" type="text" maxlength="240" value="${escapeHtml(item.note)}" placeholder="Add a note for yourself">
                </label>
            </div>
            <p id="score-error-${escapeHtml(item.id)}" class="form-error" aria-live="polite"></p>
            <div class="form-actions">
                <button class="small-button" type="submit">Save reported score</button>
                <button class="quiet-button" type="button" data-action="close-report">Cancel</button>
            </div>
        </form>
    `;
}

function renderTeacherView() {
    if (state.view === "classes") {
        appContent.innerHTML = renderTeacherClasses();
        return;
    }
    if (state.view === "classwork") {
        appContent.innerHTML = renderTeacherClasswork();
        return;
    }
    if (state.view === "scorebook") {
        appContent.innerHTML = renderTeacherScorebook();
        return;
    }
    appContent.innerHTML = renderTeacherOverview();
}

function renderTeacherOverview() {
    const classCount = state.teacher.classes.length;
    const activityCount = state.teacher.classworks.length;

    return `
        <section class="dashboard-welcome">
            <div>
                <p class="eyebrow">TEACHER WORKSPACE PREVIEW</p>
                <h1>Welcome, ${escapeHtml(state.teacher.name.split(" ")[0])}</h1>
                <p>Start by setting up a class, then add its learning activities.</p>
            </div>
            <button class="primary-button compact-button" type="button" data-action="open-class-form">+ Create a class</button>
        </section>
        <section class="stat-grid" aria-label="Teacher workspace summary">
            <article class="stat-card"><span class="stat-icon stat-icon-green" aria-hidden="true">▤</span><span class="stat-label">My classes</span><strong>${classCount}</strong></article>
            <article class="stat-card"><span class="stat-icon stat-icon-amber" aria-hidden="true">✎</span><span class="stat-label">Classwork items</span><strong>${activityCount}</strong></article>
            <article class="stat-card"><span class="stat-icon stat-icon-lilac" aria-hidden="true">◷</span><span class="stat-label">Scorebook</span><strong>Not connected</strong></article>
        </section>
        <div class="content-grid teacher-content-grid">
            <section class="surface-card work-section">
                <div class="section-title-row">
                    <div><p class="eyebrow">CLASS SETUP</p><h2>${classCount ? "Your classes" : "Create your first class"}</h2></div>
                    ${classCount ? `<button class="text-button" type="button" data-view="classes">Manage classes <span aria-hidden="true">→</span></button>` : ""}
                </div>
                ${classCount ? renderTeacherClassCards() : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✳</span><h3>Your workspace starts here</h3><p>Create a class as an adviser, then add the subjects and activities your students need.</p><button class="small-button" type="button" data-action="open-class-form">Create class</button></div>`}
                ${state.teacherClassFormOpen ? renderClassForm() : ""}
            </section>
            <aside class="surface-card class-summary">
                <p class="eyebrow">NEXT UP</p>
                <h2>Build your classwork list</h2>
                <p class="muted-copy">Create activities with a maximum score and passing threshold. Uploads and scorebooks need secure storage and backend permissions.</p>
                <button class="outline-button full-width" type="button" data-view="classwork">Go to classwork <span aria-hidden="true">→</span></button>
            </aside>
        </div>
    `;
}

function renderTeacherClasses() {
    return `
        <section class="page-heading page-heading-row">
            <div><p class="eyebrow">TEACHER WORKSPACE</p><h1>Your classes</h1><p>Create and organize classes in this local demo.</p></div>
            <button class="primary-button compact-button" type="button" data-action="open-class-form">+ Create a class</button>
        </section>
        <section class="surface-card">
            ${state.teacher.classes.length ? renderTeacherClassCards() : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✳</span><h3>No classes yet</h3><p>Create a class as an adviser to start organizing subjects and classwork.</p></div>`}
            ${state.teacherClassFormOpen ? renderClassForm() : ""}
        </section>
        <p class="helper-text decision-note">Teacher-code joining, role approvals, and subject-teacher assignments will be added with the secure data layer.</p>
    `;
}

function renderTeacherClassCards() {
    return `<div class="teacher-class-list">${state.teacher.classes.map((classroom) => `
        <article class="teacher-class-card">
            <div class="class-card-mark" aria-hidden="true">▤</div>
            <div class="teacher-class-copy">
                <span class="subject-label">${escapeHtml(classroom.grade)}</span>
                <h3>${escapeHtml(classroom.name)}</h3>
                <p>${classroom.subjects.map(escapeHtml).join(" · ")}</p>
            </div>
            <span class="class-card-count">${classroom.subjects.length} subjects</span>
        </article>
    `).join("")}</div>`;
}

function renderClassForm() {
    return `
        <form class="inline-form" data-form="create-class" novalidate>
            <div class="form-heading"><strong>Create a class</strong><span>Adviser class creation preview; no real permissions are granted.</span></div>
            <div class="form-row">
                <label>Class / section name
                    <input name="name" type="text" maxlength="60" placeholder="e.g. Sampaguita" autocomplete="off">
                </label>
                <label>Grade level
                    <input name="grade" type="text" maxlength="40" placeholder="e.g. Grade 8" autocomplete="off">
                </label>
            </div>
            <label>Subjects <span class="label-hint">Separate names with commas</span>
                <input name="subjects" type="text" maxlength="180" placeholder="Mathematics, Science, Filipino" autocomplete="off">
            </label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions">
                <button class="small-button" type="submit">Create class</button>
                <button class="quiet-button" type="button" data-action="close-class-form">Cancel</button>
            </div>
        </form>
    `;
}

function renderTeacherClasswork() {
    const classworks = state.teacher.classworks;

    return `
        <section class="page-heading page-heading-row">
            <div><p class="eyebrow">TEACHER WORKSPACE</p><h1>Classwork</h1><p>Set up activities and their score thresholds.</p></div>
            <button class="primary-button compact-button" type="button" data-action="open-work-form"${state.teacher.classes.length ? "" : " disabled"}>+ Add classwork</button>
        </section>
        ${state.teacherWorkFormOpen ? renderClassworkForm() : ""}
        <section class="surface-card">
            <div class="section-title-row"><div><p class="eyebrow">ACTIVITIES</p><h2>Your classwork</h2></div></div>
            ${classworks.length ? `<div class="teacher-work-list">${classworks.map((item) => `
                <article class="teacher-work-card">
                    <div><span class="subject-label">${escapeHtml(item.subject)} · ${escapeHtml(item.className)}</span><h3>${escapeHtml(item.title)}</h3><p>Due ${escapeHtml(formatDate(item.due))}</p></div>
                    <div class="teacher-work-scores"><span>Maximum <strong>${escapeHtml(item.maxScore)}</strong></span><span>Passing <strong>${escapeHtml(item.passingScore)}</strong></span></div>
                </article>
            `).join("")}</div>` : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✎</span><h3>No classwork yet</h3><p>${state.teacher.classes.length ? "Add an activity to one of your classes." : "Create a class first, then you can add classwork."}</p></div>`}
        </section>
        <p class="helper-text decision-note">File uploads, subject assignment checks, and student score records are not enabled in this prototype.</p>
    `;
}

function renderClassworkForm() {
    const classOptions = state.teacher.classes.map((classroom) => `
        <option value="${escapeHtml(classroom.id)}">${escapeHtml(classroom.grade)} · ${escapeHtml(classroom.name)}</option>
    `).join("");

    return `
        <form class="inline-form work-create-form" data-form="create-work" novalidate>
            <div class="form-heading"><strong>New classwork</strong><span>Set the maximum and passing scores for this activity.</span></div>
            <label>Activity title
                <input name="title" type="text" maxlength="80" placeholder="e.g. Fractions practice" autocomplete="off">
            </label>
            <div class="form-row">
                <label>Class
                    <select name="classId">${classOptions}</select>
                </label>
                <label>Subject
                    <select name="subject"></select>
                </label>
            </div>
            <div class="form-row">
                <label>Maximum score
                    <input name="maxScore" type="number" inputmode="decimal" step="any" placeholder="20">
                </label>
                <label>Passing score
                    <input name="passingScore" type="number" inputmode="decimal" step="any" placeholder="10">
                </label>
            </div>
            <label>Due date <span class="label-hint">Optional</span>
                <input name="due" type="date">
            </label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions">
                <button class="small-button" type="submit">Save classwork</button>
                <button class="quiet-button" type="button" data-action="close-work-form">Cancel</button>
            </div>
        </form>
    `;
}

function updateWorkSubjectOptions(form, selectedClassId) {
    const classroom = state.teacher.classes.find((item) => item.id === selectedClassId);
    const subjectSelect = form.querySelector('[name="subject"]');
    subjectSelect.innerHTML = classroom
        ? classroom.subjects.map((subject) => `<option value="${escapeHtml(subject)}">${escapeHtml(subject)}</option>`).join("")
        : "";
}

function renderTeacherScorebook() {
    return `
        <section class="page-heading">
            <p class="eyebrow">TEACHER WORKSPACE</p>
            <h1>Scorebook</h1>
            <p>Official score entry and student review tools are planned for the secure version.</p>
        </section>
        <section class="surface-card secure-placeholder">
            <span class="placeholder-icon" aria-hidden="true">⌑</span>
            <div>
                <h2>Scorebook is not connected yet</h2>
                <p>Student grades must be protected by verified teacher roles, class membership, and subject-level permissions. This front-end preview does not load or store student scorebooks.</p>
            </div>
        </section>
    `;
}

function showFormError(form, message) {
    const error = form.querySelector(".form-error");
    error.textContent = message;
    error.classList.toggle("is-visible", Boolean(message));
}

function handleReportSubmit(form) {
    const item = state.student.classworks.find((work) => work.id === form.dataset.id);
    if (!item) {
        showFormError(form, "This activity could not be found. Refresh the preview and try again.");
        return;
    }

    const formData = new FormData(form);
    const scoreText = String(formData.get("score") || "").trim();
    const score = Number(scoreText);
    if (!scoreText || !Number.isFinite(score) || score < 0 || score > item.maxScore) {
        showFormError(form, `Enter a number from 0 to ${item.maxScore}.`);
        form.querySelector('[name="score"]').focus();
        return;
    }

    item.reportedScore = score;
    item.note = String(formData.get("note") || "").trim();
    item.reviewRequested = false;
    item.reviewMessage = "";
    state.openReportId = "";
    renderApp();
    showToast("Your reported score was saved in this preview. The official score was not changed.");
}

function handleClassSubmit(form) {
    const formData = new FormData(form);
    const name = String(formData.get("name") || "").trim();
    const grade = String(formData.get("grade") || "").trim();
    const subjects = String(formData.get("subjects") || "").split(",").map((subject) => subject.trim()).filter(Boolean);

    if (!name || !grade || subjects.length === 0) {
        showFormError(form, "Enter a class name, grade level, and at least one subject.");
        return;
    }
    if (state.teacher.classes.some((classroom) => classroom.name.toLowerCase() === name.toLowerCase() && classroom.grade.toLowerCase() === grade.toLowerCase())) {
        showFormError(form, "That class is already in this preview.");
        return;
    }

    state.teacher.classes.push({
        id: `class-${Date.now()}`,
        name,
        grade,
        subjects
    });
    state.teacherClassFormOpen = false;
    state.view = "classes";
    renderApp();
    showToast("Class created in this preview only.");
}

function handleClassworkSubmit(form) {
    const formData = new FormData(form);
    const title = String(formData.get("title") || "").trim();
    const classroom = state.teacher.classes.find((item) => item.id === formData.get("classId"));
    const subject = String(formData.get("subject") || "").trim();
    const maxText = String(formData.get("maxScore") || "").trim();
    const passingText = String(formData.get("passingScore") || "").trim();
    const maxScore = Number(maxText);
    const passingScore = Number(passingText);

    if (!title || !classroom || !subject || !maxText || !passingText) {
        showFormError(form, "Complete the title, class, subject, maximum score, and passing score.");
        return;
    }
    if (!Number.isFinite(maxScore) || maxScore <= 0 || !Number.isFinite(passingScore) || passingScore < 0 || passingScore > maxScore) {
        showFormError(form, "Use a maximum greater than 0 and a passing score from 0 through the maximum.");
        return;
    }

    state.teacher.classworks.unshift({
        id: `work-${Date.now()}`,
        title,
        classId: classroom.id,
        className: `${classroom.grade} ${classroom.name}`,
        subject,
        maxScore,
        passingScore,
        due: String(formData.get("due") || "")
    });
    state.teacherWorkFormOpen = false;
    state.view = "classwork";
    renderApp();
    showToast("Classwork added to this preview.");
}

roleCards.forEach((card) => {
    card.addEventListener("click", () => setSelectedRole(card));
});

continueButton.addEventListener("click", startPreview);

document.querySelector("#switch-role").addEventListener("click", () => {
    document.body.classList.remove("showing-demo");
    demoApp.hidden = true;
    roleGate.hidden = false;
    selectedRole = "";
    continueButton.disabled = true;
    roleCards.forEach((card) => card.setAttribute("aria-pressed", "false"));
    roleCards[0].focus();
});

appNav.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) {
        return;
    }
    state.view = button.dataset.view;
    state.openReportId = "";
    state.teacherClassFormOpen = false;
    state.teacherWorkFormOpen = false;
    renderApp();
    appContent.focus();
});

appContent.addEventListener("click", (event) => {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton) {
        state.view = viewButton.dataset.view;
        state.openReportId = "";
        renderApp();
        appContent.focus();
        return;
    }

    const actionButton = event.target.closest("[data-action]");
    if (!actionButton) {
        return;
    }

    const action = actionButton.dataset.action;
    if (action === "report-score") {
        state.openReportId = actionButton.dataset.id;
        renderApp();
        appContent.querySelector('[name="score"]')?.focus();
    } else if (action === "close-report") {
        state.openReportId = "";
        renderApp();
    } else if (action === "open-class-form") {
        state.teacherClassFormOpen = true;
        renderApp();
        appContent.querySelector('[name="name"]')?.focus();
    } else if (action === "close-class-form") {
        state.teacherClassFormOpen = false;
        renderApp();
    } else if (action === "open-work-form") {
        if (state.teacher.classes.length === 0) {
            showToast("Create a class before adding classwork.");
            return;
        }
        state.teacherWorkFormOpen = true;
        renderApp();
        const form = appContent.querySelector('[data-form="create-work"]');
        updateWorkSubjectOptions(form, form.querySelector('[name="classId"]').value);
        form.querySelector('[name="title"]').focus();
    } else if (action === "close-work-form") {
        state.teacherWorkFormOpen = false;
        renderApp();
    }
});

appContent.addEventListener("change", (event) => {
    if (event.target.name !== "classId") {
        return;
    }
    const form = event.target.closest('[data-form="create-work"]');
    if (form) {
        updateWorkSubjectOptions(form, event.target.value);
    }
});

appContent.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) {
        return;
    }
    event.preventDefault();
    const formType = form.dataset.form;
    if (formType === "report-score") {
        handleReportSubmit(form);
    } else if (formType === "create-class") {
        handleClassSubmit(form);
    } else if (formType === "create-work") {
        handleClassworkSubmit(form);
    }
});
