(function(root, factory) {
    const bookingUtils = factory();
    if (typeof module === "object" && module.exports) {
        module.exports = bookingUtils;
    } else {
        root.WaylineBookingUtils = bookingUtils;
    }
})(typeof globalThis === "object" ? globalThis : this, function() {
    function normalizeRwandaPhoneNumber(value) {
        let phone = value.trim().replace(/[\s()-]/g, "");
        if (/^0[0-9]{9}$/.test(phone)) {
            phone = "+250" + phone.slice(1);
        } else if (/^250[0-9]{9}$/.test(phone)) {
            phone = "+" + phone;
        }
        return /^\+2507[0-9]{8}$/.test(phone) ? phone : "";
    }

    function validatePassengerNames(names, seatCount) {
        return Array.isArray(names) &&
            names.length === seatCount &&
            names.every(function(name) {
                return typeof name === "string" && name.trim().length >= 1 && name.trim().length <= 80;
            });
    }

    function formatBookingReference(bookingOrId) {
        if (bookingOrId && typeof bookingOrId === "object") {
            if (typeof bookingOrId.bookingReference === "string" && bookingOrId.bookingReference.trim()) {
                return bookingOrId.bookingReference.trim().toUpperCase();
            }
            bookingOrId = bookingOrId.id;
        }
        const uuidPart = String(bookingOrId || "").replace(/[^a-fA-F0-9]/g, "").toUpperCase();
        return uuidPart ? "WL-" + uuidPart.slice(0, 12) : "";
    }

    function createBookingIdempotencyKey() {
        if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
            return crypto.randomUUID();
        }
        if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
            const bytes = crypto.getRandomValues(new Uint8Array(16));
            return Array.from(bytes, function(byte) {
                return byte.toString(16).padStart(2, "0");
            }).join("");
        }
        throw new Error("This browser cannot generate a secure booking request key.");
    }

    return Object.freeze({
        normalizeRwandaPhoneNumber: normalizeRwandaPhoneNumber,
        validatePassengerNames: validatePassengerNames,
        formatBookingReference: formatBookingReference,
        createBookingIdempotencyKey: createBookingIdempotencyKey
    });
});
