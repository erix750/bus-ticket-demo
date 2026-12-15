"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const databaseSource = fs.readFileSync(
    path.join(__dirname, "..", "database.js"),
    "utf8",
);

function createAuthHarness(auth) {
    const calls = [];
    const client = {
        auth: {
            signUp: async function(payload) {
                calls.push({ method: "signUp", payload });
                return auth.signUp
                    ? auth.signUp(payload)
                    : { data: { user: { id: "company-user" }, session: null }, error: null };
            },
            resend: async function(payload) {
                calls.push({ method: "resend", payload });
                return auth.resend
                    ? auth.resend(payload)
                    : { data: {}, error: null };
            },
            resetPasswordForEmail: async function(email, options) {
                calls.push({ method: "resetPasswordForEmail", email, options });
                return { data: {}, error: null };
            }
        }
    };
    const window = {
        WaylineConfig: {
            supabaseUrl: "https://project.supabase.co",
            supabaseAnonKey: "test-publishable-key",
            siteUrl: "https://erix750.github.io/bus-ticket-demo/"
        },
        location: {
            protocol: "https:",
            origin: "https://wayline-preview.vercel.app",
            pathname: "/index.html"
        },
        supabase: {
            createClient: function() {
                return client;
            }
        }
    };
    const sandbox = {
        URL,
        console,
        localStorage: { removeItem: function() {} },
        window
    };

    vm.runInNewContext(databaseSource, sandbox, { filename: "database.js" });
    return { api: window.WaylineDatabase, calls };
}

test("signup redirects to the current deployment and preserves normalized email", async function() {
    const harness = createAuthHarness({});
    await harness.api.signUp("  Partner@Example.org  ", "StrongPass123!");

    assert.equal(JSON.stringify(harness.calls[0]), JSON.stringify({
        method: "signUp",
        payload: {
            email: "partner@example.org",
            password: "StrongPass123!",
            options: {
                data: { company_name: "Company application" },
                emailRedirectTo: "https://wayline-preview.vercel.app/index.html"
            }
        }
    }));
});

test("confirmation resend uses Supabase Auth and the active deployment URL", async function() {
    const harness = createAuthHarness({});
    await harness.api.resendSignupConfirmation("Partner@Example.org");

    assert.equal(JSON.stringify(harness.calls[0]), JSON.stringify({
        method: "resend",
        payload: {
            type: "signup",
            email: "partner@example.org",
            options: {
                emailRedirectTo: "https://wayline-preview.vercel.app/index.html"
            }
        }
    }));
});

test("signup errors retain Supabase status and code for user-visible diagnostics", async function() {
    const harness = createAuthHarness({
        signUp: async function() {
            return {
                data: null,
                error: {
                    message: "Email address not authorized",
                    name: "AuthApiError",
                    status: 422,
                    code: "email_address_not_authorized"
                }
            };
        }
    });

    let caught;
    try {
        await harness.api.signUp("partner@example.org", "StrongPass123!");
    } catch (error) {
        caught = error;
    }

    assert.ok(caught);
    assert.equal(caught.message, "Email address not authorized");
    assert.equal(caught.status, 422);
    assert.equal(caught.code, "email_address_not_authorized");
});
