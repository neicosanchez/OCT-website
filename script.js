import { checkSupabaseSetup, isSupabaseConfigured, supabase } from "./supabase.js";

const roleCards = document.querySelectorAll(".role-card");
const continueButton = document.querySelector("#continue-button");
const roleGate = document.querySelector("#role-gate");
const demoApp = document.querySelector("#demo-app");
const appContent = document.querySelector("#app-content");
const appNav = document.querySelector("#app-nav");
const toast = document.querySelector("#toast");
const backendStatus = document.querySelector("#backend-status");
const roleStep = document.querySelector("#role-step");
const authStep = document.querySelector("#auth-step");
const authForm = document.querySelector("#auth-form");
const authError = document.querySelector("#auth-error");
const authSubmit = document.querySelector("#auth-submit");
const authModeToggle = document.querySelector("#auth-mode-toggle");
const fullNameField = document.querySelector("#full-name-field");
const teacherAccessGuide = document.querySelector("#teacher-access-guide");

const state = {
    role: "",
    view: "overview",
    demoMode: true,
    session: null,
    profile: null,
    openReportId: "",
    teacherClassFormOpen: false,
    teacherWorkFormOpen: false,
    openOfficialScore: "",
    openReviewRequest: "",
    student: {
        name: "Alex Rivera",
        classId: "demo-class",
        className: "Sampaguita",
        grade: "Grade 8",
        teacher: "Ms. Elena Cruz",
        subjects: ["Mathematics", "Science", "Filipino", "Araling Panlipunan"],
        classmates: ["Mia Santos", "Leo Reyes", "Ava Dela Cruz", "Noah Garcia"],
        notifications: [],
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
        classworks: [],
        roles: [],
        assignments: [],
        accessRequests: [],
        accessRequest: null,
        roster: [],
        scoreRows: [],
        canCreateClass: false,
        inviteClassId: "",
        inviteCode: "",
        workFormId: ""
    }
};

const demoStudentState = JSON.parse(JSON.stringify(state.student));
const demoTeacherState = JSON.parse(JSON.stringify(state.teacher));
let selectedRole = "";
let authMode = "sign-in";
let backendReady = false;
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
const hasAtMostTwoDecimals = (value) => /^\d+(?:\.\d{1,2})?$/.test(value);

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

function openAuthStep() {
    if (!selectedRole) {
        return;
    }

    authMode = "sign-in";
    roleStep.hidden = true;
    authStep.hidden = false;
    authError.textContent = "";
    document.querySelector("#auth-role-label").textContent = selectedRole === "student" ? "STUDENT" : "TEACHER";
    document.querySelector("#auth-title").textContent = "Sign in";
    document.querySelector("#auth-description").textContent = `Sign in to your ${selectedRole} account, or create one to get started.`;
    authForm.reset();
    updateAuthMode();
    authForm.querySelector('[name="email"]').focus();
}

function updateAuthMode() {
    const signingUp = authMode === "sign-up";
    document.querySelector("#auth-title").textContent = signingUp ? "Create your account" : "Sign in";
    document.querySelector("#auth-description").textContent = signingUp
        ? selectedRole === "teacher"
            ? "Create a teacher account, then follow the access steps below."
            : "Create a student account to join your registered class with its student code."
        : selectedRole === "teacher"
            ? "Sign in to your teacher account. If you still need school access, follow the steps below."
            : "Sign in to your student account to continue.";
    teacherAccessGuide.hidden = selectedRole !== "teacher";
    fullNameField.hidden = !signingUp;
    fullNameField.querySelector("input").required = signingUp;
    authForm.querySelector('[name="password"]').autocomplete = signingUp ? "new-password" : "current-password";
    authSubmit.textContent = signingUp ? "Create account" : "Sign in";
    authSubmit.disabled = !backendReady;
    authModeToggle.textContent = signingUp ? "I already have an account" : "Create an account";
    authError.textContent = "";
}

function showAuthError(message) {
    authError.textContent = message;
    authError.classList.toggle("is-visible", Boolean(message));
}

function requireData(result, action) {
    if (result.error) {
        throw new Error(`${action}: ${result.error.message}`);
    }
    return result.data;
}

async function loadLiveWorkspace(session) {
    state.session = session;
    const userId = session.user.id;

    if (state.role === "student") {
        const enrollment = requireData(
            await supabase.from("class_students")
                .select("class_id")
                .eq("student_id", userId)
                .maybeSingle(),
            "Loading class membership failed"
        );

        state.student = {
            name: state.profile.full_name,
            classId: null,
            className: "",
            grade: "",
            teacher: "",
            subjects: [],
            classmates: [],
            notifications: [],
            classworks: []
        };

        if (enrollment) {
            const classId = enrollment.class_id;
            const classRecord = requireData(
                await supabase.from("classes")
                    .select("id, name, grade_level, section, adviser_id")
                    .eq("id", classId)
                    .single(),
                "Loading your class failed"
            );
            const [subjects, classworks, visibleProfiles, classTeachers, reports, officialScores, scoreAudit, reviews, notifications] = await Promise.all([
                supabase.from("subjects").select("id, name").eq("class_id", classId).order("name"),
                supabase.from("classwork")
                    .select("id, class_id, subject_id, grading_period_id, title, description, due_at, max_score, passing_score, is_required")
                    .eq("class_id", classId)
                    .order("due_at", { ascending: true, nullsFirst: false }),
                supabase.from("profiles").select("user_id, full_name, account_type"),
                supabase.from("class_teacher_subjects").select("teacher_id").eq("class_id", classId),
                supabase.from("student_score_reports").select("classwork_id, score, note").eq("student_id", userId),
                supabase.from("official_scores").select("classwork_id, score").eq("student_id", userId),
                supabase.from("official_score_audit").select("classwork_id, old_score").eq("student_id", userId),
                supabase.from("score_review_requests")
                    .select("id, classwork_id, message, status, created_at")
                    .eq("student_id", userId)
                    .eq("status", "pending"),
                supabase.from("notifications").select("id, message, read_at, created_at")
                    .eq("user_id", userId)
                    .is("read_at", null)
                    .order("created_at", { ascending: false })
            ]);

            const subjectRows = requireData(subjects, "Loading class subjects failed");
            const workRows = requireData(classworks, "Loading classwork failed");
            const profileRows = requireData(visibleProfiles, "Loading class members failed");
            const teacherRows = requireData(classTeachers, "Loading teacher assignments failed");
            const reportRows = requireData(reports, "Loading your reported scores failed");
            const officialRows = requireData(officialScores, "Loading your official scores failed");
            const auditRows = requireData(scoreAudit, "Loading your score history failed");
            const reviewRows = requireData(reviews, "Loading score review requests failed");
            const notificationRows = requireData(notifications, "Loading notifications failed");
            const profilesById = new Map(profileRows.map((profile) => [profile.user_id, profile]));
            const subjectsById = new Map(subjectRows.map((subject) => [subject.id, subject]));
            const reportsByWork = new Map(reportRows.map((record) => [record.classwork_id, record]));
            const officialByWork = new Map(officialRows.map((record) => [record.classwork_id, record]));
            const reviewsByWork = new Map(reviewRows.map((record) => [record.classwork_id, record]));
            const auditByWork = new Map();
            auditRows.forEach((record) => {
                if (!auditByWork.has(record.classwork_id)) {
                    auditByWork.set(record.classwork_id, []);
                }
                auditByWork.get(record.classwork_id).push(record);
            });
            const adviser = profilesById.get(classRecord.adviser_id);

            state.student = {
                name: state.profile.full_name,
                classId,
                className: classRecord.section ? `${classRecord.name} · ${classRecord.section}` : classRecord.name,
                grade: classRecord.grade_level,
                teacher: adviser ? adviser.full_name : "Class adviser",
                subjects: subjectRows.map((subject) => subject.name),
                classmates: profileRows
                    .filter((profile) => profile.account_type === "student" && profile.user_id !== userId)
                    .map((profile) => profile.full_name),
                teachers: [...new Set([classRecord.adviser_id, ...teacherRows.map((row) => row.teacher_id)])]
                    .map((teacherId) => profilesById.get(teacherId)?.full_name)
                    .filter(Boolean),
                notifications: notificationRows,
                classworks: workRows.map((work) => {
                    const report = reportsByWork.get(work.id);
                    const official = officialByWork.get(work.id);
                    const review = reviewsByWork.get(work.id);
                    return {
                        id: work.id,
                        title: work.title,
                        description: work.description || "",
                        subject: subjectsById.get(work.subject_id)?.name || "Subject",
                        due: work.due_at,
                        maxScore: work.max_score,
                        passingScore: work.passing_score,
                        isRequired: work.is_required,
                        reportedScore: report?.score ?? null,
                        officialScore: official?.score ?? null,
                        officialCorrected: (auditByWork.get(work.id) || []).some((record) => record.old_score !== null),
                        note: report?.note || "",
                        reviewRequested: Boolean(review),
                        reviewId: review?.id || "",
                        reviewMessage: review?.message || ""
                    };
                })
            };
        }
    } else {
        const [staffResult, ownRequestResult] = await Promise.all([
            supabase.from("school_staff").select("school_id, role").eq("user_id", userId),
            supabase.from("teacher_access_requests")
                .select("status, requested_role, approved_role, requested_at, reviewed_at")
                .eq("user_id", userId)
                .maybeSingle()
        ]);
        const staffRows = requireData(staffResult, "Loading teacher approvals failed");
        const ownAccessRequest = requireData(ownRequestResult, "Loading your teacher access request failed");
        const isSchoolAdmin = staffRows.some((row) => row.role === "school_admin");
        const [classResult, assignmentResult, requestResult] = await Promise.all([
            supabase.from("classes")
                .select("id, school_id, name, grade_level, section, adviser_id")
                .order("created_at", { ascending: true }),
            supabase.from("class_teacher_subjects").select("class_id, subject_id").eq("teacher_id", userId),
            isSchoolAdmin
                ? supabase.from("teacher_access_requests")
                    .select("user_id, requested_role, requested_at")
                    .eq("status", "pending")
                    .neq("user_id", userId)
                    .order("requested_at", { ascending: true })
                : Promise.resolve({ data: [], error: null })
        ]);
        const classRows = requireData(classResult, "Loading assigned classes failed");
        const assignments = requireData(assignmentResult, "Loading subject assignments failed");
        const accessRequests = requireData(requestResult, "Loading teacher access requests failed");
        const classIds = classRows.map((classroom) => classroom.id);
        const [subjectRows, workRows, rosterRows] = classIds.length
            ? await Promise.all([
                supabase.from("subjects").select("id, class_id, name").in("class_id", classIds).order("name"),
                supabase.from("classwork")
                    .select("id, class_id, subject_id, grading_period_id, title, description, due_at, max_score, passing_score, is_required")
                    .in("class_id", classIds)
                    .order("due_at", { ascending: true, nullsFirst: false }),
                supabase.from("class_students").select("class_id, student_id").in("class_id", classIds)
            ])
            : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }];

        const subjects = requireData(subjectRows, "Loading subjects failed");
        const works = requireData(workRows, "Loading classwork failed");
        const roster = requireData(rosterRows, "Loading class rosters failed");
        const workIds = works.map((work) => work.id);
        const studentIds = [...new Set(roster.map((row) => row.student_id))];
        const requestUserIds = accessRequests.map((request) => request.user_id);
        const visibleUserIds = [...new Set([...studentIds, ...requestUserIds])];
        const [profileResult, reportResult, officialResult, reviewResult] = await Promise.all([
            visibleUserIds.length
                ? supabase.from("profiles").select("user_id, full_name").in("user_id", visibleUserIds)
                : Promise.resolve({ data: [], error: null }),
            workIds.length
                ? supabase.from("student_score_reports").select("classwork_id, student_id, score, note").in("classwork_id", workIds)
                : Promise.resolve({ data: [], error: null }),
            workIds.length
                ? supabase.from("official_scores").select("classwork_id, student_id, score, updated_at").in("classwork_id", workIds)
                : Promise.resolve({ data: [], error: null }),
            workIds.length
                ? supabase.from("score_review_requests").select("id, classwork_id, student_id, message, status").in("classwork_id", workIds).eq("status", "pending")
                : Promise.resolve({ data: [], error: null })
        ]);

        const teacherProfiles = requireData(profileResult, "Loading student names failed");
        const reports = requireData(reportResult, "Loading student reports failed");
        const officialScores = requireData(officialResult, "Loading official scores failed");
        const reviews = requireData(reviewResult, "Loading review requests failed");
        const auditResult = workIds.length
            ? await supabase.from("official_score_audit")
                .select("classwork_id, student_id, old_score")
                .in("classwork_id", workIds)
            : { data: [], error: null };
        const auditRows = requireData(auditResult, "Loading official score history failed");
        const subjectsById = new Map(subjects.map((subject) => [subject.id, subject]));
        const classesById = new Map(classRows.map((classroom) => [classroom.id, classroom]));
        const profileById = new Map(teacherProfiles.map((profile) => [profile.user_id, profile]));
        const mappedAccessRequests = accessRequests.map((request) => {
            const profile = profileById.get(request.user_id);
            if (!profile) {
                throw new Error("A teacher access request has no visible profile. Check the Supabase profile access policy.");
            }
            return {
                userId: request.user_id,
                name: profile.full_name,
                requestedRole: request.requested_role,
                requestedAt: request.requested_at
            };
        });

        state.teacher = {
            ...state.teacher,
            name: state.profile.full_name,
            roles: staffRows.map((row) => row.role),
            assignments,
            accessRequests: mappedAccessRequests,
            accessRequest: ownAccessRequest,
            canCreateClass: staffRows.some((row) => row.role === "adviser"),
            classes: classRows.map((classroom) => ({
                id: classroom.id,
                name: classroom.name,
                grade: classroom.grade_level,
                section: classroom.section,
                adviserId: classroom.adviser_id,
                manageable: classroom.adviser_id === userId,
                subjects: subjects.filter((subject) => subject.class_id === classroom.id)
            })),
            classworks: works.map((work) => ({
                id: work.id,
                classId: work.class_id,
                className: `${classesById.get(work.class_id)?.grade_level || ""} ${classesById.get(work.class_id)?.name || ""}`.trim(),
                subjectId: work.subject_id,
                title: work.title,
                description: work.description || "",
                subject: subjectsById.get(work.subject_id)?.name || "Subject",
                due: work.due_at,
                maxScore: work.max_score,
                passingScore: work.passing_score,
                isRequired: work.is_required,
                gradingPeriodId: work.grading_period_id
            })),
            roster: roster.map((row) => ({
                classId: row.class_id,
                studentId: row.student_id,
                name: profileById.get(row.student_id)?.full_name || "Student"
            })),
            scoreRows: { reports, officialScores, reviews, audit: auditRows },
            inviteClassId: "",
            inviteCode: "",
            workFormId: ""
        };
    }

    document.body.classList.add("showing-demo");
    roleGate.hidden = true;
    authStep.hidden = true;
    demoApp.hidden = false;
    state.view = "overview";
    renderApp();
    appContent.focus();
}

async function initializeSupabase() {
    if (!isSupabaseConfigured) {
        backendStatus.textContent = "Supabase is not configured in this environment. Copy .env.example to .env.local.";
        return;
    }

    backendStatus.textContent = "Checking Supabase setup…";
    try {
        const setup = await checkSupabaseSetup();
        backendReady = setup.ready;
        backendStatus.textContent = setup.message;
        authSubmit.disabled = !backendReady;

        if (!backendReady) {
            return;
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) {
            backendStatus.textContent = `Supabase is ready, but the saved session could not be read: ${error.message}`;
            return;
        }
        if (data.session) {
            await authenticateSession(data.session);
        }
    } catch (error) {
        backendStatus.textContent = `Could not reach Supabase: ${error instanceof Error ? error.message : "Unknown connection error."}`;
    }
}

async function authenticateSession(session) {
    const profile = requireData(
        await supabase.from("profiles")
            .select("user_id, account_type, full_name")
            .eq("user_id", session.user.id)
            .maybeSingle(),
        "Loading your profile failed"
    );

    if (!profile) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
            throw new Error(`Your profile is missing and sign-out failed: ${signOutError.message}`);
        }
        throw new Error("Your profile is not ready. Ask the school administrator to check the database setup.");
    }

    if (selectedRole && profile.account_type !== selectedRole) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
            throw new Error(`This is a ${profile.account_type} account, and sign-out failed: ${signOutError.message}`);
        }
        throw new Error(`This is a ${profile.account_type} account. Choose that account type and sign in again.`);
    }

    selectedRole = profile.account_type;
    roleCards.forEach((card) => {
        card.setAttribute("aria-pressed", String(card.dataset.role === selectedRole));
    });
    state.demoMode = false;
    state.session = session;
    state.profile = profile;
    state.role = profile.account_type;
    state.teacher = JSON.parse(JSON.stringify(demoTeacherState));
    state.teacher.generatedClassCode = "";
    state.teacher.generatedInviteCode = "";
    await loadLiveWorkspace(session);
    authForm.reset();
}

async function handleAuthSubmit(event) {
    event.preventDefault();
    showAuthError("");

    if (!supabase || !backendReady) {
        showAuthError("Apply the Supabase SQL setup and confirm the client configuration before using accounts.");
        return;
    }

    const formData = new FormData(authForm);
    const email = String(formData.get("email") || "").trim().toLowerCase();
    const password = String(formData.get("password") || "");
    const fullName = String(formData.get("full_name") || "").trim();
    const emailInput = authForm.querySelector('[name="email"]');

    if (!emailInput.checkValidity()) {
        showAuthError("Enter a valid email address.");
        emailInput.focus();
        return;
    }
    if (password.length < 8) {
        showAuthError("Your password must be at least 8 characters.");
        authForm.querySelector('[name="password"]').focus();
        return;
    }
    if (authMode === "sign-up" && !fullName) {
        showAuthError("Enter your full name.");
        fullNameField.querySelector("input").focus();
        return;
    }

    authSubmit.disabled = true;
    try {
        if (authMode === "sign-up") {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        account_type: selectedRole,
                        full_name: fullName
                    },
                    emailRedirectTo: window.location.origin
                }
            });
            if (error) {
                throw error;
            }
            if (data.session) {
                await authenticateSession(data.session);
            } else {
                authMode = "sign-in";
                updateAuthMode();
                showAuthError("Account created. Check your email to confirm it, then sign in.");
            }
        } else {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) {
                throw error;
            }
            await authenticateSession(data.session);
        }
    } catch (error) {
        showAuthError(error instanceof Error ? error.message : "The account request failed. Please try again.");
    } finally {
        authSubmit.disabled = !backendReady;
    }
}

function returnToRoleSelection() {
    demoApp.hidden = true;
    document.body.classList.remove("showing-demo");
    roleGate.hidden = false;
    authStep.hidden = true;
    roleStep.hidden = false;
    selectedRole = "";
    state.demoMode = true;
    state.session = null;
    state.profile = null;
    authForm.reset();
    roleCards.forEach((card) => card.setAttribute("aria-pressed", "false"));
    continueButton.disabled = true;
    roleCards[0].focus();
}

function startDemoPreview() {
    if (!selectedRole) {
        return;
    }

    state.role = selectedRole;
    state.demoMode = true;
    state.session = null;
    state.profile = null;
    state.student = JSON.parse(JSON.stringify(demoStudentState));
    state.teacher = JSON.parse(JSON.stringify(demoTeacherState));
    authForm.reset();
    state.view = "overview";
    state.openReportId = "";
    if (selectedRole === "teacher") {
        state.teacher = {
            ...state.teacher,
            name: "Jordan Lee",
            classes: [],
            classworks: [],
            roles: [],
            assignments: [],
            roster: [],
            scoreRows: { reports: [], officialScores: [], reviews: [] },
            canCreateClass: true,
            inviteClassId: "",
            inviteCode: ""
        };
    }
    authStep.hidden = true;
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
    document.querySelector("#account-name").textContent = state.demoMode
        ? `${name} · ${isStudent ? "Student" : "Teacher"} demo`
        : `${name} · ${isStudent ? "Student" : "Teacher"}`;
    const banner = document.querySelector(".demo-banner");
    banner.hidden = false;
    banner.innerHTML = state.demoMode
        ? `<span aria-hidden="true">ⓘ</span><p><strong>Demo preview only.</strong> Names and scores are fictional, changes reset when you refresh, and this prototype does not enforce account or data permissions.</p>`
        : `<span aria-hidden="true">✓</span><p><strong>Live account.</strong> Class and score access is controlled by Supabase row-level security.</p>`;
    document.querySelector("#switch-role").textContent = state.demoMode ? "Exit demo" : "Sign out";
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
    if (!state.demoMode && !state.student.classId) {
        appContent.innerHTML = state.view === "class"
            ? `<section class="page-heading"><p class="eyebrow">YOUR CLASS</p><h1>Join your class</h1><p>Use the student code from your adviser.</p></section>${renderJoinClassForm()}`
            : renderStudentJoinClass();
        return;
    }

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

    const notifications = state.student.notifications.length
        ? `<section class="notification-list" aria-label="Notifications">${state.student.notifications.slice(0, 3).map((notification) => `
            <p><span aria-hidden="true">✉</span><span>${escapeHtml(notification.message)}</span><button class="quiet-button" type="button" data-action="mark-notification-read" data-id="${escapeHtml(notification.id)}">Mark read</button></p>
        `).join("")}</section>`
        : "";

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
        ${notifications}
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

function renderStudentJoinClass() {
    return `
        <section class="dashboard-welcome">
            <div>
                <p class="eyebrow">STUDENT DASHBOARD</p>
                <h1>Welcome, ${escapeHtml(state.student.name.split(" ")[0])}</h1>
                <p>Join your registered class with the code provided by your adviser.</p>
            </div>
        </section>
        <section class="surface-card join-class-card">
            <p class="eyebrow">CLASS MEMBERSHIP</p>
            <h2>Join your class</h2>
            <p class="helper-text">Your account can join one class. An invalid, expired, or already-used code will show a clear message.</p>
            ${renderJoinClassForm()}
        </section>
    `;
}

function renderJoinClassForm() {
    return `
        <form class="inline-form" data-form="join-class" novalidate>
            <label>Student class code
                <input name="code" type="text" maxlength="64" autocomplete="off" autocapitalize="characters" placeholder="Enter your class code">
            </label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions"><button class="small-button" type="submit">Join class</button></div>
        </form>
    `;
}

function renderStudentClass() {
    if (!state.student.classId) {
        return `<section class="surface-card empty-state"><span class="empty-icon" aria-hidden="true">✳</span><h2>You're not in a class yet</h2><p>Join with the student code from your adviser.</p>${renderJoinClassForm()}</section>`;
    }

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
                ${(state.student.teachers || [state.student.teacher]).map((teacher) => `<p class="person-row"><span class="avatar-small">${escapeHtml(teacher.charAt(0))}</span>${escapeHtml(teacher)}</p>`).join("")}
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
        scoreRows.push(renderScoreRow(
            item.officialCorrected ? "Teacher-corrected score" : "Teacher-recorded score",
            item.officialScore,
            item
        ));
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
            <div class="work-meta"><span>Max ${escapeHtml(item.maxScore)} points</span><span>Passing: ${escapeHtml(item.passingScore)}</span><span>${item.isRequired ? "Required" : "Optional"}</span></div>
            ${item.description ? `<p class="work-description">${escapeHtml(item.description)}</p>` : ""}
            <div class="score-rows">
                ${noScores ? `<span class="status-pill status-missing">Missing</span>` : scoreRows.join("")}
                ${hasReport && !hasOfficial ? `<span class="status-pill status-reported">Reported · awaiting official score</span>` : ""}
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
                    <input name="score" type="number" inputmode="decimal" min="0" max="${escapeHtml(item.maxScore)}" step="0.01" autocomplete="off" aria-describedby="score-error-${escapeHtml(item.id)}" value="${item.reportedScore === null ? "" : escapeHtml(item.reportedScore)}">
                </label>
                <label class="note-field">Optional note for your teacher
                    <input name="note" type="text" maxlength="240" value="${escapeHtml(item.note)}" placeholder="Add a note for your teacher">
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
    const canCreateClass = state.demoMode || state.teacher.canCreateClass;
    const isSchoolAdmin = !state.demoMode && state.teacher.roles.includes("school_admin");
    const isHeadTeacher = !state.demoMode && state.teacher.roles.includes("head_teacher");
    const accessRequestRejected = state.teacher.accessRequest?.status === "rejected";
    const accessRequestPending = state.teacher.accessRequest?.status === "pending";
    const hasTeacherAccess = canCreateClass
        || state.teacher.assignments.length > 0
        || state.teacher.roles.includes("head_teacher")
        || isSchoolAdmin;
    const classSetup = classCount
        ? renderTeacherClassCards()
        : canCreateClass
            ? `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✳</span><h3>Your workspace starts here</h3><p>Create a class as an adviser, then add the subjects and activities your students need.</p><button class="small-button" type="button" data-action="open-class-form">Create class</button></div>`
            : isSchoolAdmin
                ? `<div class="empty-state"><span class="empty-icon" aria-hidden="true">⌑</span><h3>School administration</h3><p>Administrator access is limited to teacher-role approvals. Advisers manage class and score records.</p></div>`
                : isHeadTeacher
                    ? `<div class="empty-state"><span class="empty-icon" aria-hidden="true">⌑</span><h3>Read-only school overview</h3><p>No class records are available to review yet.</p></div>`
                        : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">⌑</span><h3>${accessRequestRejected ? "School role request declined" : accessRequestPending ? "School role request pending" : "No class access yet"}</h3><p>${accessRequestRejected ? "You may still accept a subject invitation from an adviser. Contact the school administrator if you need to discuss this decision." : accessRequestPending ? "A school administrator is reviewing your Adviser or Head Teacher request. A subject invitation is a separate, class-scoped path." : "Accept a subject invitation from an adviser, or ask a school administrator to review your school-role request."}</p></div>`;
    const welcomeText = isSchoolAdmin
        ? "Review school-level teacher role requests. Class and score access stays with authorized class staff."
        : isHeadTeacher
            ? "Review class, teacher, student, and score information across the school. You have read-only access."
        : hasTeacherAccess
            ? "Manage the classes and subjects assigned to you."
            : "Accept a subject invitation from an adviser, or request a school role for administrator review.";

    return `
        <section class="dashboard-welcome">
            <div>
                <p class="eyebrow">${state.demoMode ? "TEACHER WORKSPACE PREVIEW" : "TEACHER WORKSPACE"}</p>
                <h1>Welcome, ${escapeHtml(state.teacher.name.split(" ")[0])}</h1>
                <p>${welcomeText}</p>
            </div>
            ${canCreateClass ? `<button class="primary-button compact-button" type="button" data-action="open-class-form">+ Create a class</button>` : ""}
        </section>
        ${renderTeacherRoleRequest()}
        ${renderTeacherAccessRequests()}
        <section class="stat-grid" aria-label="Teacher workspace summary">
            <article class="stat-card"><span class="stat-icon stat-icon-green" aria-hidden="true">▤</span><span class="stat-label">My classes</span><strong>${classCount}</strong></article>
            <article class="stat-card"><span class="stat-icon stat-icon-amber" aria-hidden="true">✎</span><span class="stat-label">Classwork items</span><strong>${activityCount}</strong></article>
            <article class="stat-card"><span class="stat-icon stat-icon-lilac" aria-hidden="true">◷</span><span class="stat-label">Scorebook</span><strong>${state.demoMode ? "Demo only" : "Live records"}</strong></article>
        </section>
        <div class="content-grid teacher-content-grid">
            <section class="surface-card work-section">
                <div class="section-title-row">
                    <div><p class="eyebrow">CLASS SETUP</p><h2>${classCount ? "Your classes" : "Create your first class"}</h2></div>
                    ${classCount ? `<button class="text-button" type="button" data-view="classes">Manage classes <span aria-hidden="true">→</span></button>` : ""}
                </div>
                ${classSetup}
                ${state.teacherClassFormOpen ? renderClassForm() : ""}
                ${!state.demoMode && !state.teacher.roles.includes("head_teacher") ? renderTeacherInvitationForm() : ""}
                ${state.teacher.generatedClassCode ? renderStudentCodeNotice() : ""}
            </section>
            <aside class="surface-card class-summary">
                <p class="eyebrow">NEXT UP</p>
                <h2>Build your classwork list</h2>
                <p class="muted-copy">Create class activities and manage official score entries. File uploads are not enabled in this version.</p>
                <button class="outline-button full-width" type="button" data-view="classwork">Go to classwork <span aria-hidden="true">→</span></button>
            </aside>
        </div>
    `;
}

function renderTeacherClasses() {
    return `
        <section class="page-heading page-heading-row">
            <div><p class="eyebrow">TEACHER WORKSPACE</p><h1>Your classes</h1><p>${state.demoMode ? "Create and organize classes in this local demo." : "Classes you advise or subjects assigned to you."}</p></div>
            ${state.demoMode || state.teacher.canCreateClass ? `<button class="primary-button compact-button" type="button" data-action="open-class-form">+ Create a class</button>` : ""}
        </section>
        ${renderTeacherRoleRequest()}
        ${renderTeacherAccessRequests()}
        <section class="surface-card">
            ${state.teacher.classes.length ? renderTeacherClassCards() : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✳</span><h3>No classes yet</h3><p>${state.teacher.canCreateClass || state.demoMode ? "Create a class as an adviser to start organizing subjects and classwork." : state.teacher.roles.includes("school_admin") ? "School administrator access does not include class or score records." : state.teacher.roles.includes("head_teacher") ? "There are no classes to oversee yet." : "Your approved class assignments will appear here."}</p></div>`}
            ${state.teacherClassFormOpen ? renderClassForm() : ""}
            ${!state.teacher.classes.length && !state.teacher.canCreateClass && !state.demoMode ? renderTeacherInvitationForm() : ""}
            ${state.teacher.inviteClassId ? renderTeacherInvitationCreator() : ""}
            ${state.teacher.generatedClassCode ? renderStudentCodeNotice() : ""}
            ${state.teacher.generatedInviteCode ? renderTeacherCodeNotice() : ""}
        </section>
        ${state.demoMode ? `<p class="helper-text decision-note">Teacher-code joining and role approvals are not simulated as real permissions in demo mode.</p>` : ""}
    `;
}

function renderTeacherAccessRequests() {
    if (state.demoMode || !state.teacher.roles.includes("school_admin")) {
        return "";
    }

    const requests = state.teacher.accessRequests.filter((request) => request.userId !== state.session?.user?.id);
    return `
        <section class="surface-card access-request-panel" aria-labelledby="access-request-title">
            <div class="section-title-row">
                <div><p class="eyebrow">SCHOOL ADMINISTRATION</p><h2 id="access-request-title">Teacher role requests</h2></div>
            </div>
            <p class="helper-text">Approving Adviser allows class creation and management. Head Teacher is read-only across the school. Subject access is granted separately by an adviser's invitation. Your own access request appears separately and cannot be approved by you.</p>
            ${requests.length ? `<div class="access-request-list">${requests.map((request) => `
                <article class="access-request-row">
                    <div><strong>${escapeHtml(request.name)}</strong><span>Requested ${escapeHtml(request.requestedRole === "adviser" ? "Adviser" : "Head Teacher")} · ${escapeHtml(formatDate(request.requestedAt?.slice(0, 10)))}</span></div>
                    <div class="work-card-actions">
                        <button class="small-button" type="button" data-action="review-teacher-access" data-user-id="${escapeHtml(request.userId)}" data-decision="approved" data-role="adviser">Approve as Adviser</button>
                        <button class="small-button" type="button" data-action="review-teacher-access" data-user-id="${escapeHtml(request.userId)}" data-decision="approved" data-role="head_teacher">Approve as Head Teacher</button>
                        <button class="quiet-button" type="button" data-action="review-teacher-access" data-user-id="${escapeHtml(request.userId)}" data-decision="rejected">Reject</button>
                    </div>
                </article>
            `).join("")}</div>` : `<div class="empty-state"><h3>No other pending requests</h3><p>Teacher accounts that request Adviser or Head Teacher access appear here for review.</p></div>`}
        </section>
    `;
}

function renderTeacherRoleRequest() {
    if (state.demoMode || state.teacher.roles.some((role) => ["adviser", "head_teacher"].includes(role))) {
        return "";
    }

    const isSchoolAdmin = state.teacher.roles.includes("school_admin");
    const request = state.teacher.accessRequest;
    if (request?.status === "pending") {
        const roleName = request.requested_role === "adviser" ? "Adviser" : "Head Teacher";
        return `
            <section class="surface-card access-request-panel" aria-live="polite">
                <p class="eyebrow">SCHOOL ROLE REQUEST</p>
                <h2>Request pending</h2>
                <p class="helper-text">${isSchoolAdmin
                    ? `Your request for ${roleName} access must be reviewed by a different School Administrator; your administrator role does not grant class or score access. If you are the only administrator, ask your trusted E-Tala setup contact to provision another administrator first.`
                    : `Your request for ${roleName} access is awaiting School Administrator review. While you wait, it does not grant class or score access. If your school has no administrator set up yet, contact your E-Tala setup contact; the first administrator must be provisioned by a trusted operator.`}</p>
            </section>
        `;
    }

    return `
        <form class="inline-form role-request-form" data-form="request-teacher-access" novalidate>
            <div class="form-heading"><strong>${request?.status === "rejected" ? "Request school role access again" : isSchoolAdmin ? "Need separate teacher access too?" : "What kind of teacher access do you need?"}</strong><span>${isSchoolAdmin
                ? "School Administrator access is for reviewing requests only. Request Adviser to manage classes or Head Teacher for read-only school oversight; another administrator must approve. For subject teaching, ask an Adviser for an invitation."
                : "Choose Adviser to create and manage classes, or Head Teacher for read-only school oversight. A School Administrator must approve either request. Teaching a subject? Ask an Adviser to invite you instead."}</span></div>
            <label>Intended school role
                <select name="role" required>
                    <option value="">Choose a role</option>
                    <option value="adviser">Adviser (can create and manage classes)</option>
                    <option value="head_teacher">Head Teacher (read-only school oversight)</option>
                </select>
            </label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions"><button class="small-button" type="submit">Send role request</button></div>
        </form>
    `;
}

function renderTeacherClassCards() {
    return `<div class="teacher-class-list">${state.teacher.classes.map((classroom) => `
        <article class="teacher-class-card">
            <div class="class-card-mark" aria-hidden="true">▤</div>
            <div class="teacher-class-copy">
                <span class="subject-label">${escapeHtml(classroom.grade)}</span>
                <h3>${escapeHtml(classroom.name)}</h3>
                <p>${classroom.subjects.map((subject) => escapeHtml(typeof subject === "string" ? subject : subject.name)).join(" · ")}</p>
            </div>
            <span class="class-card-count">${classroom.subjects.length} subjects</span>
            ${classroom.manageable && !state.demoMode ? `
                <div class="teacher-class-actions">
                    <button class="small-button" type="button" data-action="open-teacher-invite" data-class-id="${escapeHtml(classroom.id)}">Invite subject teacher</button>
                    <button class="quiet-button" type="button" data-action="rotate-student-code" data-class-id="${escapeHtml(classroom.id)}">Rotate student code</button>
                </div>
            ` : ""}
        </article>
    `).join("")}</div>`;
}

function getWritableSubjects(classroom) {
    if (state.demoMode || classroom.manageable) {
        return classroom.subjects;
    }
    const assignedIds = new Set(state.teacher.assignments
        .filter((assignment) => assignment.class_id === classroom.id)
        .map((assignment) => assignment.subject_id));
    return classroom.subjects.filter((subject) => assignedIds.has(subject.id));
}

function renderStudentCodeNotice() {
    return `
        <div class="one-time-code">
            <strong>Student class code — share it with your students</strong>
            <code>${escapeHtml(state.teacher.generatedClassCode)}</code>
            <span>Copy it now; this code is shown only in this browser session.</span>
        </div>
    `;
}

function renderTeacherInvitationCreator() {
    const classroom = state.teacher.classes.find((item) => item.id === state.teacher.inviteClassId);
    if (!classroom) {
        return "";
    }
    const subjects = classroom.subjects.filter((subject) => typeof subject !== "string");
    return `
        <form class="inline-form" data-form="create-teacher-invite">
            <div class="form-heading"><strong>Invite a subject teacher to ${escapeHtml(classroom.name)}</strong><span>Invitations expire in 7 days and can be used once.</span></div>
            <label>Teacher email <span class="label-hint">Optional restriction to an existing account email</span>
                <input name="email" type="email" maxlength="254" autocomplete="off">
            </label>
            <fieldset class="subject-checkboxes">
                <legend>Assign subjects</legend>
                ${subjects.map((subject) => `<label><input type="checkbox" name="subject_ids" value="${escapeHtml(subject.id)}"> ${escapeHtml(subject.name)}</label>`).join("")}
            </fieldset>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions"><button class="small-button" type="submit">Create invitation code</button><button class="quiet-button" type="button" data-action="close-teacher-invite">Cancel</button></div>
        </form>
    `;
}

function renderTeacherCodeNotice() {
    return `
        <div class="one-time-code">
            <strong>Teacher invitation code — share it only with the invited teacher</strong>
            <code>${escapeHtml(state.teacher.generatedInviteCode)}</code>
            <span>This code grants only the selected subjects, expires in 7 days, and is usable once.</span>
            <button class="quiet-button" type="button" data-action="dismiss-invite-code">Dismiss</button>
        </div>
    `;
}

function renderTeacherInvitationForm() {
    return `
        <form class="inline-form" data-form="accept-teacher-invite" novalidate>
            <div class="form-heading"><strong>Accept a teacher invitation</strong><span>Ask your adviser for an invitation code; its subject access is pre-scoped.</span></div>
            <label>Teacher invitation code
                <input name="code" type="text" maxlength="64" autocomplete="off" autocapitalize="characters" placeholder="Enter your invitation code">
            </label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions"><button class="small-button" type="submit">Join assigned subject</button></div>
        </form>
    `;
}

function renderClassForm() {
    return `
        <form class="inline-form" data-form="create-class" novalidate>
            <div class="form-heading"><strong>Create a class</strong><span>${state.demoMode ? "Demo only; this does not grant real class access." : "An approved adviser can create a class and receive its student join code."}</span></div>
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
    const canAddClasswork = state.demoMode
        || state.teacher.classes.some((classroom) => getWritableSubjects(classroom).length > 0);

    return `
        <section class="page-heading page-heading-row">
            <div><p class="eyebrow">TEACHER WORKSPACE</p><h1>Classwork</h1><p>Set up activities and their score thresholds.</p></div>
            <button class="primary-button compact-button" type="button" data-action="open-work-form"${canAddClasswork ? "" : " disabled"}>+ Add classwork</button>
        </section>
        ${state.teacherWorkFormOpen ? renderClassworkForm() : ""}
        <section class="surface-card">
            <div class="section-title-row"><div><p class="eyebrow">ACTIVITIES</p><h2>Your classwork</h2></div></div>
            ${classworks.length ? `<div class="teacher-work-list">${classworks.map((item) => `
                <article class="teacher-work-card">
                    <div class="teacher-work-copy">
                        <span class="subject-label">${escapeHtml(item.subject)} · ${escapeHtml(item.className)}</span>
                        <h3>${escapeHtml(item.title)}</h3>
                        ${item.description ? `<p>${escapeHtml(item.description)}</p>` : ""}
                        <p>Due ${escapeHtml(formatDate(item.due))} · ${item.isRequired ? "Required" : "Optional"}</p>
                    </div>
                    <div class="teacher-work-actions">
                        <div class="teacher-work-scores"><span>Maximum <strong>${escapeHtml(item.maxScore)}</strong></span><span>Passing <strong>${escapeHtml(item.passingScore)}</strong></span></div>
                        ${canEditClasswork(item) ? `<button class="quiet-button" type="button" data-action="edit-classwork" data-id="${escapeHtml(item.id)}">Edit</button>` : ""}
                    </div>
                </article>
            `).join("")}</div>` : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">✎</span><h3>No classwork yet</h3><p>${state.teacher.classes.length ? "Add an activity to one of your classes." : "Create a class first, then you can add classwork."}</p></div>`}
        </section>
        ${state.demoMode ? `<p class="helper-text decision-note">File uploads and real student records are not enabled in demo mode.</p>` : ""}
    `;
}

function renderClassworkForm() {
    const work = state.teacher.classworks.find((item) => item.id === state.teacher.workFormId);
    const editableClasses = state.teacher.classes.filter((classroom) =>
        state.demoMode || getWritableSubjects(classroom).length > 0);
    const selectedClassId = work?.classId || editableClasses[0]?.id || "";
    const classOptions = editableClasses.map((classroom) => `
        <option value="${escapeHtml(classroom.id)}"${classroom.id === selectedClassId ? " selected" : ""}>${escapeHtml(classroom.grade)} · ${escapeHtml(classroom.name)}</option>
    `).join("");
    const selectedClass = state.teacher.classes.find((classroom) => classroom.id === selectedClassId);
    const subjectOptions = selectedClass
        ? getWritableSubjects(selectedClass).map((subject) => {
            const value = typeof subject === "string" ? subject : subject.id;
            const label = typeof subject === "string" ? subject : subject.name;
            return `<option value="${escapeHtml(value)}"${value === work?.subjectId ? " selected" : ""}>${escapeHtml(label)}</option>`;
        }).join("")
        : "";

    return `
        <form class="inline-form work-create-form" data-form="create-work"${work ? ` data-work-id="${escapeHtml(work.id)}"` : ""} novalidate>
            <div class="form-heading"><strong>${work ? "Edit classwork" : "New classwork"}</strong><span>Set the activity details and score thresholds. File attachments are not enabled.</span></div>
            <label>Activity title
                <input name="title" type="text" maxlength="160" placeholder="e.g. Fractions practice" autocomplete="off" value="${escapeHtml(work?.title || "")}">
            </label>
            <div class="form-row">
                <label>Class
                    <select name="classId" required>${classOptions}</select>
                </label>
                <label>Subject
                    <select name="subject" required>${subjectOptions}</select>
                </label>
            </div>
            <label>Instructions <span class="label-hint">Optional · up to 2,000 characters</span>
                <textarea name="description" rows="3" maxlength="2000">${escapeHtml(work?.description || "")}</textarea>
            </label>
            <div class="form-row">
                <label>Maximum score
                    <input name="maxScore" type="number" inputmode="decimal" min="0.01" max="999999.99" step="0.01" placeholder="20" value="${work ? escapeHtml(work.maxScore) : ""}" required>
                </label>
                <label>Passing score
                    <input name="passingScore" type="number" inputmode="decimal" min="0" max="999999.99" step="0.01" placeholder="10" value="${work ? escapeHtml(work.passingScore) : ""}" required>
                </label>
            </div>
            <label>Due date <span class="label-hint">Optional</span>
                <input name="due" type="date" value="${escapeHtml(work?.due || "")}">
            </label>
            <label class="inline-checkbox"><input name="isRequired" type="checkbox"${work?.isRequired !== false ? " checked" : ""}> Required activity</label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions">
                <button class="small-button" type="submit">${work ? "Save changes" : "Save classwork"}</button>
                <button class="quiet-button" type="button" data-action="close-work-form">Cancel</button>
            </div>
        </form>
    `;
}

function updateWorkSubjectOptions(form, selectedClassId, selectedSubjectId = "") {
    const classroom = state.teacher.classes.find((item) => item.id === selectedClassId);
    const subjectSelect = form.querySelector('[name="subject"]');
    const subjects = classroom ? getWritableSubjects(classroom) : [];
    subjectSelect.innerHTML = subjects.map((subject) => {
        const value = typeof subject === "string" ? subject : subject.id;
        const label = typeof subject === "string" ? subject : subject.name;
        return `<option value="${escapeHtml(value)}"${value === selectedSubjectId ? " selected" : ""}>${escapeHtml(label)}</option>`;
    }).join("");
}

function renderTeacherScorebook() {
    if (state.demoMode) {
        return `
            <section class="page-heading"><p class="eyebrow">TEACHER WORKSPACE</p><h1>Scorebook</h1><p>Real scorebooks are available only after sign-in and database setup.</p></section>
            <section class="surface-card secure-placeholder"><span class="placeholder-icon" aria-hidden="true">⌑</span><div><h2>Fictional demo has no class roster</h2><p>No real student score data is loaded into demo mode.</p></div></section>
        `;
    }

    const reportsByKey = new Map(state.teacher.scoreRows.reports.map((row) => [`${row.classwork_id}:${row.student_id}`, row]));
    const officialByKey = new Map(state.teacher.scoreRows.officialScores.map((row) => [`${row.classwork_id}:${row.student_id}`, row]));
    const reviewsByKey = new Map(state.teacher.scoreRows.reviews.map((row) => [`${row.classwork_id}:${row.student_id}`, row]));
    const auditByKey = new Map();
    state.teacher.scoreRows.audit.forEach((row) => {
        const key = `${row.classwork_id}:${row.student_id}`;
        if (!auditByKey.has(key)) {
            auditByKey.set(key, []);
        }
        auditByKey.get(key).push(row);
    });
    const rows = state.teacher.classworks.flatMap((work) => state.teacher.roster
        .filter((student) => student.classId === work.classId)
        .map((student) => {
            const key = `${work.id}:${student.studentId}`;
            return {
                work,
                student,
                report: reportsByKey.get(key),
                official: officialByKey.get(key),
                review: reviewsByKey.get(key),
                officialCorrected: (auditByKey.get(key) || []).some((record) => record.old_score !== null),
                canWrite: canWriteScores(work)
            };
        }));

    return `
        <section class="page-heading">
            <p class="eyebrow">TEACHER WORKSPACE</p>
            <h1>Scorebook</h1>
            <p>Student-reported values and official scores are kept as separate records.</p>
        </section>
        ${rows.length ? `<section class="scorebook-list">${rows.map((row) => renderScorebookRow(row)).join("")}</section>` : `<section class="surface-card empty-state"><span class="empty-icon" aria-hidden="true">▤</span><h2>No score records to show</h2><p>Scores appear here for students and classwork within your authorized classes and subjects.</p></section>`}
        <p class="helper-text decision-note">Final-grade computation stays disabled until the applicable DepEd method and grading-period rules are confirmed.</p>
    `;
}

function canWriteScores(work) {
    const classroom = state.teacher.classes.find((item) => item.id === work.classId);
    return Boolean(classroom?.manageable) || state.teacher.assignments.some((assignment) =>
        assignment.class_id === work.classId && assignment.subject_id === work.subjectId);
}

function canEditClasswork(work) {
    const classroom = state.teacher.classes.find((item) => item.id === work.classId);
    return state.demoMode || Boolean(classroom?.manageable) || state.teacher.assignments.some((assignment) =>
        assignment.class_id === work.classId && assignment.subject_id === work.subjectId);
}

function renderScorebookRow({ work, student, report, official, review, officialCorrected, canWrite }) {
    const rowKey = `${work.id}:${student.studentId}`;
    const reportText = report ? `${escapeHtml(report.score)} / ${escapeHtml(work.maxScore)}` : "Not reported";
    const officialText = official ? `${escapeHtml(official.score)} / ${escapeHtml(work.maxScore)}` : "Missing";
    const reportedStatus = report
        ? `<span class="status-pill ${isPassing(report.score, work.passingScore) ? "status-passing" : "status-below"}">${isPassing(report.score, work.passingScore) ? "Reported · passing" : "Reported · below passing"}</span>`
        : `<span class="status-pill status-missing">Not reported</span>`;
    const officialStatus = official
        ? `<span class="status-pill ${isPassing(official.score, work.passingScore) ? "status-passing" : "status-below"}">${officialCorrected ? "Teacher-corrected" : "Teacher-recorded"} · ${isPassing(official.score, work.passingScore) ? "Passing" : "Below passing"}</span>`
        : `<span class="status-pill status-missing">Missing</span>`;
    const isScoreFormOpen = state.openOfficialScore === rowKey;
    const isReviewFormOpen = state.openReviewRequest === rowKey;

    return `
        <article class="surface-card scorebook-row">
            <div class="scorebook-row-heading">
                <div><span class="subject-label">${escapeHtml(work.subject)} · ${escapeHtml(work.className)}</span><h2>${escapeHtml(work.title)}</h2><p class="helper-text">${escapeHtml(student.name)}</p></div>
                <div class="teacher-work-scores"><span>Max <strong>${escapeHtml(work.maxScore)}</strong></span><span>Passing <strong>${escapeHtml(work.passingScore)}</strong></span></div>
            </div>
            <div class="scorebook-values">
                <div><span>Student reported</span><strong>${reportText}</strong>${reportedStatus}${report?.note ? `<span class="score-note">${escapeHtml(report.note)}</span>` : ""}</div>
                <div><span>Official score</span><strong>${officialText}</strong>${officialStatus}</div>
            </div>
            ${review?.status === "pending" ? `<div class="review-request"><strong>Review requested</strong><span>${escapeHtml(review.message)}</span></div>` : ""}
            ${canWrite && isScoreFormOpen ? renderOfficialScoreForm(work, student, official) : ""}
            ${canWrite && isReviewFormOpen ? renderReviewRequestForm(work, student) : ""}
            ${canWrite ? `<div class="work-card-actions"><button class="small-button" type="button" data-action="edit-official-score" data-work-id="${escapeHtml(work.id)}" data-student-id="${escapeHtml(student.studentId)}">${official ? "Correct official score" : "Record official score"}</button>${report && review?.status !== "pending" ? `<button class="quiet-button" type="button" data-action="request-review" data-work-id="${escapeHtml(work.id)}" data-student-id="${escapeHtml(student.studentId)}">Request score review</button>` : ""}</div>` : ""}
        </article>
    `;
}

function renderOfficialScoreForm(work, student, official) {
    return `
        <form class="inline-form score-entry-form" data-form="official-score" data-work-id="${escapeHtml(work.id)}" data-student-id="${escapeHtml(student.studentId)}" data-max-score="${escapeHtml(work.maxScore)}" novalidate>
            <div class="form-heading"><strong>Official score for ${escapeHtml(student.name)}</strong><span>Authorized teacher entry. This value is separate from the student's report.</span></div>
            <label>Score (0–${escapeHtml(work.maxScore)})
                <input name="score" type="number" inputmode="decimal" min="0" max="${escapeHtml(work.maxScore)}" step="0.01" value="${official ? escapeHtml(official.score) : ""}">
            </label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions"><button class="small-button" type="submit">Save official score</button><button class="quiet-button" type="button" data-action="close-official-score">Cancel</button></div>
        </form>
    `;
}

function renderReviewRequestForm(work, student) {
    return `
        <form class="inline-form" data-form="request-review" data-work-id="${escapeHtml(work.id)}" data-student-id="${escapeHtml(student.studentId)}" novalidate>
            <div class="form-heading"><strong>Request a score review</strong><span>This sends an in-app notification to the student.</span></div>
            <label>Message
                <input name="message" type="text" maxlength="1000" placeholder="Please review your reported score." value="Please review your reported score.">
            </label>
            <p class="form-error" aria-live="polite"></p>
            <div class="form-actions"><button class="small-button" type="submit">Send review request</button><button class="quiet-button" type="button" data-action="close-review-request">Cancel</button></div>
        </form>
    `;
}

function showFormError(form, message) {
    const error = form.querySelector(".form-error");
    error.textContent = message;
    error.classList.toggle("is-visible", Boolean(message));
}

async function handleReportSubmit(form) {
    const item = state.student.classworks.find((work) => work.id === form.dataset.id);
    if (!item) {
        showFormError(form, "This activity could not be found. Refresh the preview and try again.");
        return;
    }

    const formData = new FormData(form);
    const scoreText = String(formData.get("score") || "").trim();
    const score = Number(scoreText);
    if (!hasAtMostTwoDecimals(scoreText) || !Number.isFinite(score) || score < 0 || score > item.maxScore) {
        showFormError(form, `Enter a number from 0 to ${item.maxScore}.`);
        form.querySelector('[name="score"]').focus();
        return;
    }

    const note = String(formData.get("note") || "").trim();
    if (state.demoMode) {
        item.reportedScore = score;
        item.note = note;
        item.reviewRequested = false;
        item.reviewMessage = "";
    } else {
        const { error } = await supabase.from("student_score_reports").upsert({
            classwork_id: item.id,
            student_id: state.session.user.id,
            score,
            note: note || null
        }, { onConflict: "classwork_id,student_id" });
        if (error) {
            throw new Error(`Saving your reported score failed: ${error.message}`);
        }

        if (item.reviewId) {
            const { error: reviewError } = await supabase.from("score_review_requests")
                .update({ status: "acknowledged", student_response: note || "I updated my reported score." })
                .eq("id", item.reviewId);
            if (reviewError) {
                await loadLiveWorkspace(state.session);
                throw new Error(`Your score was saved, but acknowledging the review request failed: ${reviewError.message}`);
            }
        }
        await loadLiveWorkspace(state.session);
    }

    state.openReportId = "";
    renderApp();
    showToast(state.demoMode
        ? "Your reported score was saved in this preview. The official score was not changed."
        : "Your reported score was saved. The official score was not changed.");
}

async function handleJoinClass(form) {
    const code = String(new FormData(form).get("code") || "").trim();
    if (code.length < 8 || code.length > 64) {
        showFormError(form, "Enter the class code from your adviser.");
        return;
    }

    const { error } = await supabase.rpc("join_class_by_code", { p_code: code });
    if (error) {
        showFormError(form, error.message);
        return;
    }
    await loadLiveWorkspace(state.session);
    showToast("You joined your class.");
}

async function handleTeacherInviteAccept(form) {
    const code = String(new FormData(form).get("code") || "").trim();
    if (code.length < 8 || code.length > 64) {
        showFormError(form, "Enter the invitation code from your adviser.");
        return;
    }

    const { error } = await supabase.rpc("accept_teacher_invitation", { p_code: code });
    if (error) {
        showFormError(form, error.message);
        return;
    }
    await loadLiveWorkspace(state.session);
    showToast("Your assigned subjects are now available.");
}

async function handleTeacherInviteCreate(form) {
    const subjectIds = new FormData(form).getAll("subject_ids");
    const email = String(new FormData(form).get("email") || "").trim();
    const emailInput = form.elements.namedItem("email");
    if (subjectIds.length === 0) {
        showFormError(form, "Choose at least one subject for this invitation.");
        return;
    }
    if (email && emailInput.validity.typeMismatch) {
        showFormError(form, "Enter a valid email address or leave the field blank.");
        return;
    }

    const { data, error } = await supabase.rpc("create_teacher_invitation", {
        p_class_id: state.teacher.inviteClassId,
        p_subject_ids: subjectIds,
        p_teacher_email: email || null
    });
    if (error) {
        showFormError(form, error.message);
        return;
    }
    state.teacher.generatedInviteCode = data;
    state.teacher.inviteClassId = "";
    state.view = "classes";
    renderApp();
}

async function handleTeacherAccessReview(button) {
    const decision = button.dataset.decision;
    const role = decision === "approved" ? button.dataset.role : null;
    const { error } = await supabase.rpc("review_teacher_access_request", {
        p_user_id: button.dataset.userId,
        p_decision: decision,
        p_role: role
    });
    if (error) {
        showToast(`Could not review teacher access: ${error.message}`);
        return;
    }

    await loadLiveWorkspace(state.session);
    showToast(decision === "approved"
        ? `Teacher approved as ${role === "adviser" ? "Adviser" : "Head Teacher"}.`
        : "Teacher access request rejected.");
}

async function handleTeacherAccessRequest(form) {
    const role = String(new FormData(form).get("role") || "");
    if (!["adviser", "head_teacher"].includes(role)) {
        showFormError(form, "Choose Adviser or Head Teacher.");
        return;
    }

    const { error } = await supabase.rpc("request_teacher_access", { p_role: role });
    if (error) {
        showFormError(form, error.message);
        return;
    }

    await loadLiveWorkspace(state.session);
    showToast("Your school role request was sent for administrator review.");
}

async function handleRotateStudentCode(classId) {
    const { data, error } = await supabase.rpc("rotate_student_class_code", { p_class_id: classId });
    if (error) {
        showToast(`Could not rotate class code: ${error.message}`);
        return;
    }
    state.teacher.generatedClassCode = data;
    state.view = "classes";
    renderApp();
}

async function handleClassSubmit(form) {
    const formData = new FormData(form);
    const name = String(formData.get("name") || "").trim();
    const grade = String(formData.get("grade") || "").trim();
    const subjects = String(formData.get("subjects") || "").split(",").map((subject) => subject.trim()).filter(Boolean);

    if (!name || !grade || subjects.length === 0) {
        showFormError(form, "Enter a class name, grade level, and at least one subject.");
        return;
    }
    if (state.demoMode && state.teacher.classes.some((classroom) => classroom.name.toLowerCase() === name.toLowerCase() && classroom.grade.toLowerCase() === grade.toLowerCase())) {
        showFormError(form, "That class is already in this preview.");
        return;
    }

    if (state.demoMode) {
        state.teacher.classes.push({
            id: `class-${Date.now()}`,
            name,
            grade,
            subjects,
            manageable: true
        });
    } else {
        const { data, error } = await supabase.rpc("create_adviser_class", {
            p_name: name,
            p_grade_level: grade,
            p_section: null,
            p_subjects: subjects
        });
        if (error) {
            showFormError(form, error.message);
            return;
        }
        state.teacher.generatedClassCode = data.student_code;
    }

    state.teacherClassFormOpen = false;
    state.view = state.demoMode ? "classes" : "overview";
    if (!state.demoMode) {
        await loadLiveWorkspace(state.session);
    }
    renderApp();
    showToast(state.demoMode ? "Class created in this preview only." : "Class created. Copy its student join code before leaving this page.");
}

async function handleClassworkSubmit(form) {
    const formData = new FormData(form);
    const title = String(formData.get("title") || "").trim();
    const classroom = state.teacher.classes.find((item) => item.id === formData.get("classId"));
    const subjectValue = String(formData.get("subject") || "").trim();
    const maxText = String(formData.get("maxScore") || "").trim();
    const passingText = String(formData.get("passingScore") || "").trim();
    const maxScore = Number(maxText);
    const passingScore = Number(passingText);
    const description = String(formData.get("description") || "").trim();
    const work = state.teacher.classworks.find((item) => item.id === form.dataset.workId);
    const due = String(formData.get("due") || "");
    const isRequired = formData.has("isRequired");

    if (!title || title.length > 160 || !classroom || !subjectValue || !maxText || !passingText) {
        showFormError(form, "Complete the title, class, subject, maximum score, and passing score.");
        return;
    }
    if (description.length > 2000) {
        showFormError(form, "Instructions must be 2,000 characters or fewer.");
        return;
    }
    if (!hasAtMostTwoDecimals(maxText) || !hasAtMostTwoDecimals(passingText)
        || !Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 999999.99
        || !Number.isFinite(passingScore) || passingScore < 0 || passingScore > maxScore) {
        showFormError(form, "Use a maximum greater than 0 and a passing score from 0 through the maximum.");
        return;
    }
    if (form.dataset.workId && !work) {
        showFormError(form, "This classwork item could not be found. Refresh and try again.");
        return;
    }

    if (state.demoMode) {
        const values = {
            title,
            classId: classroom.id,
            className: `${classroom.grade} ${classroom.name}`,
            subject: subjectValue,
            description,
            maxScore,
            passingScore,
            due,
            isRequired
        };
        if (work) {
            Object.assign(work, values);
        } else {
            state.teacher.classworks.unshift({ id: `work-${Date.now()}`, ...values });
        }
    } else {
        const values = {
            class_id: classroom.id,
            subject_id: subjectValue,
            title,
            description: description || null,
            max_score: maxScore,
            passing_score: passingScore,
            due_at: due || null,
            is_required: isRequired,
            grading_period_id: work && work.classId === classroom.id ? work.gradingPeriodId : null
        };
        const { error } = work
            ? await supabase.from("classwork").update(values).eq("id", work.id)
            : await supabase.from("classwork").insert(values);
        if (error) {
            showFormError(form, error.message);
            return;
        }
        await loadLiveWorkspace(state.session);
    }

    state.teacherWorkFormOpen = false;
    state.teacher.workFormId = "";
    state.view = "classwork";
    renderApp();
    showToast(state.demoMode
        ? work ? "Classwork updated in this preview." : "Classwork added to this preview."
        : work ? "Classwork changes saved." : "Classwork saved.");
}

async function handleOfficialScoreSubmit(form) {
    const formData = new FormData(form);
    const workId = form.dataset.workId;
    const studentId = form.dataset.studentId;
    const maxScore = Number(form.dataset.maxScore);
    const scoreText = String(formData.get("score") || "").trim();
    const score = Number(scoreText);
    if (!hasAtMostTwoDecimals(scoreText) || !Number.isFinite(score) || score < 0 || score > maxScore) {
        showFormError(form, `Enter a number from 0 to ${maxScore}.`);
        form.querySelector('[name="score"]').focus();
        return;
    }

    const { error } = await supabase.from("official_scores").upsert({
        classwork_id: workId,
        student_id: studentId,
        score
    }, { onConflict: "classwork_id,student_id" });
    if (error) {
        showFormError(form, error.message);
        return;
    }
    state.openOfficialScore = "";
    await loadLiveWorkspace(state.session);
    showToast("Official score saved. The student's report remains unchanged.");
}

async function handleReviewRequestSubmit(form) {
    const message = String(new FormData(form).get("message") || "").trim();
    if (!message) {
        showFormError(form, "Enter a message for the student.");
        return;
    }

    const { error } = await supabase.from("score_review_requests").insert({
        classwork_id: form.dataset.workId,
        student_id: form.dataset.studentId,
        created_by: state.session.user.id,
        message
    });
    if (error) {
        showFormError(form, error.message);
        return;
    }
    state.openReviewRequest = "";
    await loadLiveWorkspace(state.session);
    showToast("Review request sent to the student.");
}

async function handleNotificationRead(button) {
    const { error } = await supabase.from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", button.dataset.id);
    if (error) {
        showToast(`Could not mark notification as read: ${error.message}`);
        return;
    }

    await loadLiveWorkspace(state.session);
    showToast("Notification marked as read.");
}

roleCards.forEach((card) => {
    card.addEventListener("click", () => setSelectedRole(card));
});

continueButton.addEventListener("click", openAuthStep);
authModeToggle.addEventListener("click", () => {
    authMode = authMode === "sign-in" ? "sign-up" : "sign-in";
    updateAuthMode();
});
authForm.addEventListener("submit", (event) => {
    void handleAuthSubmit(event);
});
document.querySelector("#auth-back-button").addEventListener("click", () => {
    authStep.hidden = true;
    roleStep.hidden = false;
    roleCards[0].focus();
});
document.querySelector("#demo-preview-button").addEventListener("click", startDemoPreview);

document.querySelector("#switch-role").addEventListener("click", async () => {
    if (!state.demoMode && supabase) {
        const { error } = await supabase.auth.signOut();
        if (error) {
            showToast(`Sign-out failed: ${error.message}`);
            return;
        }
    }
    returnToRoleSelection();
});

if (supabase) {
    supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT" && !state.demoMode && roleGate.hidden) {
            returnToRoleSelection();
        }
    });
}

appNav.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) {
        return;
    }
    state.view = button.dataset.view;
    state.openReportId = "";
    state.teacherClassFormOpen = false;
    state.teacherWorkFormOpen = false;
    state.teacher.workFormId = "";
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
        state.teacher.workFormId = "";
        state.teacherWorkFormOpen = true;
        renderApp();
        const form = appContent.querySelector('[data-form="create-work"]');
        updateWorkSubjectOptions(form, form.querySelector('[name="classId"]').value);
        form.querySelector('[name="title"]').focus();
    } else if (action === "edit-classwork") {
        state.teacher.workFormId = actionButton.dataset.id;
        state.teacherWorkFormOpen = true;
        state.view = "classwork";
        renderApp();
        appContent.querySelector('[data-form="create-work"] [name="title"]')?.focus();
    } else if (action === "close-work-form") {
        state.teacherWorkFormOpen = false;
        state.teacher.workFormId = "";
        renderApp();
    } else if (action === "open-teacher-invite") {
        state.teacher.inviteClassId = actionButton.dataset.classId;
        state.teacher.generatedInviteCode = "";
        state.view = "classes";
        renderApp();
        appContent.querySelector('[data-form="create-teacher-invite"] [name="email"]')?.focus();
    } else if (action === "rotate-student-code") {
        void handleRotateStudentCode(actionButton.dataset.classId).catch((error) => {
            showToast(`Could not rotate class code: ${error.message}`);
        });
    } else if (action === "review-teacher-access") {
        void handleTeacherAccessReview(actionButton).catch((error) => {
            showToast(`Could not review teacher access: ${error.message}`);
        });
    } else if (action === "mark-notification-read") {
        void handleNotificationRead(actionButton).catch((error) => {
            showToast(`Could not mark notification as read: ${error.message}`);
        });
    } else if (action === "close-teacher-invite") {
        state.teacher.inviteClassId = "";
        renderApp();
    } else if (action === "dismiss-invite-code") {
        state.teacher.generatedInviteCode = "";
        renderApp();
    } else if (action === "edit-official-score") {
        state.openOfficialScore = `${actionButton.dataset.workId}:${actionButton.dataset.studentId}`;
        state.openReviewRequest = "";
        renderApp();
        appContent.querySelector('[data-form="official-score"] [name="score"]')?.focus();
    } else if (action === "close-official-score") {
        state.openOfficialScore = "";
        renderApp();
    } else if (action === "request-review") {
        state.openReviewRequest = `${actionButton.dataset.workId}:${actionButton.dataset.studentId}`;
        state.openOfficialScore = "";
        renderApp();
        appContent.querySelector('[data-form="request-review"] [name="message"]')?.focus();
    } else if (action === "close-review-request") {
        state.openReviewRequest = "";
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
    const handlers = {
        "report-score": handleReportSubmit,
        "join-class": handleJoinClass,
        "accept-teacher-invite": handleTeacherInviteAccept,
        "create-teacher-invite": handleTeacherInviteCreate,
        "request-teacher-access": handleTeacherAccessRequest,
        "create-class": handleClassSubmit,
        "create-work": handleClassworkSubmit,
        "official-score": handleOfficialScoreSubmit,
        "request-review": handleReviewRequestSubmit
    };
    const handler = handlers[form.dataset.form];
    if (handler) {
        void handler(form).catch((error) => {
            showFormError(form, error instanceof Error ? error.message : "The request failed. Please try again.");
        });
    }
});

void initializeSupabase();
