"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    validateCompanyApplication,
    validateCompanyEbmInformation,
    isLicenceExpiring,
    getLocalApplicationPreviewStep
} = require("../company-application-utils");

const validApplication = {
    companyName: "Akagera Coaches",
    representativeName: "Aline Uwase",
    officialEmail: "office@example.rw",
    contactPhone: "+250781234567",
    companyAddress: "Kigali",
    companyLocation: "Kigali",
    rdbRegistrationNumber: "RDB-123456",
    tin: "123456789",
    transportLicenseNumber: "RURA-2026-001",
    transportLicenseType: "Passenger transport",
    licenseIssueDate: "2025-01-01",
    licenseExpiryDate: "2027-01-01",
    allowedRoutesAreas: "Kigali - Huye"
};
const validEbmInformation = {
    tin: "123456789",
    vatRegistered: true,
    ticketTaxCategory: "Passenger transport",
    ebmDeviceIdentifier: "VSDC-12345",
    rraRegisteredBusinessName: "Akagera Coaches Ltd",
    certificatePath: "company/certificate.pdf",
    ownerConfirmation: true
};

test("accepts a complete application with an unexpired licence", function() {
    assert.equal(validateCompanyApplication(validApplication, "2026-06-01"), "");
});

test("requires a 9-digit TIN and a future licence expiry", function() {
    assert.match(validateCompanyApplication(
        Object.assign({}, validApplication, { tin: "12345" }),
        "2026-06-01"
    ), /TIN/);
    assert.match(validateCompanyApplication(
        Object.assign({}, validApplication, { licenseExpiryDate: "2026-06-01" }),
        "2026-06-01"
    ), /valid beyond today/);
});

test("rejects malformed, future-issued, and reversed licence dates", function() {
    assert.match(validateCompanyApplication(
        Object.assign({}, validApplication, { licenseIssueDate: "2025-02-30" }),
        "2026-06-01"
    ), /valid licence issue/);
    assert.match(validateCompanyApplication(
        Object.assign({}, validApplication, { licenseIssueDate: "2026-06-02" }),
        "2026-06-01"
    ), /future/);
    assert.match(validateCompanyApplication(
        Object.assign({}, validApplication, {
            licenseIssueDate: "2026-06-01",
            licenseExpiryDate: "2026-05-01"
        }),
        "2026-06-01"
    ), /valid beyond today/);
});

test("warns for expired licences and licences expiring within 30 days", function() {
    assert.equal(isLicenceExpiring("2026-06-29", "2026-06-01"), true);
    assert.equal(isLicenceExpiring("2026-05-31", "2026-06-01"), true);
    assert.equal(isLicenceExpiring("2026-07-02", "2026-06-01"), false);
    assert.equal(isLicenceExpiring("invalid", "2026-06-01"), false);
});

test("allows localhost application previews for steps 3 through 5 only", function() {
    assert.equal(getLocalApplicationPreviewStep("localhost", "?step=3"), 3);
    assert.equal(getLocalApplicationPreviewStep("127.0.0.1", "?step=4"), 4);
    assert.equal(getLocalApplicationPreviewStep("::1", "?step=5"), 5);
    assert.equal(getLocalApplicationPreviewStep("localhost", "?step=2"), null);
});

test("does not allow application previews on public hosts or for invalid steps", function() {
    assert.equal(getLocalApplicationPreviewStep("wayline.example", "?step=3"), null);
    assert.equal(getLocalApplicationPreviewStep("localhost", "?step=6"), null);
    assert.equal(getLocalApplicationPreviewStep("localhost", "?step=3.0"), null);
});

test("accepts complete company EBM information with an existing certificate", function() {
    assert.equal(validateCompanyEbmInformation(validEbmInformation), "");
});

test("requires valid TIN, VAT status, category, device, business name, certificate, and confirmation", function() {
    assert.match(validateCompanyEbmInformation(
        Object.assign({}, validEbmInformation, { tin: "12345" })
    ), /9-digit Rwanda TIN/);
    assert.match(validateCompanyEbmInformation(
        Object.assign({}, validEbmInformation, { vatRegistered: null })
    ), /VAT registered/);
    assert.match(validateCompanyEbmInformation(
        Object.assign({}, validEbmInformation, { ticketTaxCategory: "" })
    ), /required RRA\/EBM/);
    assert.match(validateCompanyEbmInformation(
        Object.assign({}, validEbmInformation, { certificatePath: "", ownerConfirmation: false })
    ), /confirmation/);
});

test("rejects unsupported, oversized, and overlong EBM credentials", function() {
    assert.match(validateCompanyEbmInformation(Object.assign({}, validEbmInformation, {
        certificatePath: "",
        certificate: { type: "text/plain", size: 12 }
    })), /certificate must be PDF/);
    assert.match(validateCompanyEbmInformation(Object.assign({}, validEbmInformation, {
        certificatePath: "",
        certificate: { type: "application/pdf", size: 10 * 1024 * 1024 + 1 }
    })), /certificate must be PDF/);
    assert.match(validateCompanyEbmInformation(Object.assign({}, validEbmInformation, {
        credentials: "x".repeat(10001)
    })), /10,000 characters/);
});
