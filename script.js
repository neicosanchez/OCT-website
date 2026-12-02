const roleCards = document.querySelectorAll(".role-card");
const continueButton = document.querySelector("#continue-button");
const roleStep = document.querySelector("#role-step");
const nextStep = document.querySelector("#next-step");
const nextTitle = document.querySelector("#next-title");
const nextDescription = document.querySelector("#next-description");
const backButton = document.querySelector("#back-button");

let selectedRole = "";

roleCards.forEach((card) => {
    card.addEventListener("click", () => {
        selectedRole = card.dataset.role;

        roleCards.forEach((option) => {
            option.setAttribute("aria-pressed", String(option === card));
        });

        continueButton.disabled = false;
    });
});

continueButton.addEventListener("click", () => {
    if (!selectedRole) {
        return;
    }

    const roleName = selectedRole === "student" ? "student" : "teacher";
    nextTitle.textContent = `Welcome, ${roleName}!`;
    nextDescription.textContent = `You’ll use E-Tala as a ${roleName}. We’ll shape your starting page around that choice.`;
    roleStep.hidden = true;
    nextStep.hidden = false;
    backButton.focus();
});

backButton.addEventListener("click", () => {
    nextStep.hidden = true;
    roleStep.hidden = false;
    continueButton.focus();
});
