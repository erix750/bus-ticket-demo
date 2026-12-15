(function() {
    if (!window.supabase) {
        throw new Error("Supabase JavaScript client failed to load. Check the script order in index.html.");
    }

    const config = window.WaylineConfig || {};
    const supabaseUrl = (config.supabaseUrl || "").trim();
    const supabaseAnonKey = (config.supabaseAnonKey || "").trim();

    if (!supabaseUrl || !supabaseAnonKey) {
        throw new Error("Missing Supabase configuration. Update config.js with your project URL and anon key.");
    }

    const supabase = window.supabase.createClient(supabaseUrl, supabaseAnonKey);
    let activeCompanyId = "";
    const passengerAuth = window.supabase.createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
            storageKey: "wayline-passenger-lookup-auth"
        }
    });
    try {
        localStorage.removeItem("wayline-booking-tokens");
    } catch (error) {
        console.error("Could not clear saved passenger booking access tokens.", error);
    }

    function throwIfError(result) {
        if (result.error) throw new Error(result.error.message);
        return result.data;
    }

    function throwAuthError(result) {
        if (result.error) {
            const error = new Error(result.error.message || "Supabase Auth returned an error.");
            error.name = result.error.name || "AuthApiError";
            if (result.error.status) error.status = result.error.status;
            if (result.error.code) error.code = result.error.code;
            throw error;
        }
        return result.data;
    }

    function normalizeEmail(email) {
        return String(email || "").trim().toLowerCase();
    }

    function getAuthRedirectUrl() {
        const location = window.location;
        if (
            location &&
            (location.protocol === "http:" || location.protocol === "https:")
        ) {
            return new URL(location.pathname || "/", location.origin).toString();
        }
        const siteUrl = (config.siteUrl || "").trim();
        if (!siteUrl) {
            throw new Error("Set the published Wayline URL in config.js before requesting an email link.");
        }
        return siteUrl;
    }

    function isValidEmail(email) {
        const normalizedEmail = normalizeEmail(email);
        const addressParts = normalizedEmail.split("@");
        return normalizedEmail.length <= 254 &&
            addressParts.length === 2 &&
            addressParts[0].length <= 64 &&
            /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?)$/.test(normalizedEmail);
    }

    function getPasswordValidationError(password) {
        if (typeof password !== "string" || password.length < 12 || password.length > 128) {
            return "Use a password between 12 and 128 characters.";
        }
        if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) ||
            !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
            return "Include an uppercase letter, a lowercase letter, a number, and a symbol.";
        }
        return "";
    }

    function mapBus(record) {
        const company = Array.isArray(record.companies) ? record.companies[0] : record.companies;
        return {
            id: record.id,
            companyId: record.company_id,
            company: company ? company.name : "",
            name: record.name,
            from: record.from_city,
            to: record.to_city,
            date: record.travel_date,
            departureTime: String(record.departure_time).slice(0, 5),
            totalSeats: record.total_seats,
            availableSeats: record.available_seats,
            fare: Number(record.fare),
            routeDistanceKm: Number(record.route_distance_km) || 0,
            estimatedDurationMinutes: Number(record.estimated_duration_minutes) || 0,
            intermediateStops: record.intermediate_stops || "",
            fareCategory: record.fare_category || "intercity",
            plateNumber: record.plate_number || "",
            insuranceExpiry: record.insurance_expiry || "",
            technicalInspectionExpiry: record.technical_inspection_expiry || "",
            routeSegments: Array.isArray(record.route_segments) ? record.route_segments.map(function(segment) {
                return {
                    from: segment.from,
                    to: segment.to,
                    distanceKm: Number(segment.distanceKm),
                    fare: Number(segment.fare)
                };
            }) : [],
            isActive: record.is_active !== false,
            isCancelled: record.is_cancelled === true,
            logo: company ? company.logo_data : "",
            licenseValidUntil: company ? company.transport_license_valid_until : "",
            isWaylineVerified: Boolean(company && company.wayline_verified)
        };
    }

    function isMissingCompanyVerificationColumn(error) {
        return error &&
            ["42703", "PGRST204"].includes(error.code) &&
            /wayline_verified|transport_license_valid_until/.test(error.message || "");
    }

    function mapBooking(record, companyView) {
        const passengerNames = Array.isArray(record.passenger_names)
            ? record.passenger_names.map(function(name) { return String(name).trim(); }).filter(Boolean)
            : [];
        return {
            id: record.id,
            bookingReference: record.booking_reference || "",
            busId: record.bus_id,
            companyId: record.company_id || "",
            name: record.passenger_name,
            names: passengerNames.length ? passengerNames : (record.passenger_name ? [record.passenger_name] : []),
            phone: record.passenger_phone || "",
            companyId: record.company_id,
            company: record.company_name || "",
            busName: record.bus_name,
            from: record.from_city,
            to: record.to_city,
            date: record.travel_date,
            departureTime: String(record.departure_time).slice(0, 5),
            estimatedDurationMinutes: Number(record.estimated_duration_minutes) || 0,
            intermediateStops: record.intermediate_stops || "",
            seats: record.seat_count,
            baseFare: Number(record.base_fare),
            platformFee: Number(record.platform_fee),
            totalFare: Number(record.total_fare),
            paymentMethod: record.payment_method,
            paymentStatus: record.payment_status,
            cancelled: Boolean(record.cancelled),
            reservationExpiresAt: record.reservation_expires_at || "",
            expiredAt: record.expired_at || "",
            companyView: companyView
        };
    }

    async function loadBuses() {
        let result = await supabase
            .from("buses")
            .select("*, companies(name, logo_data, wayline_verified, transport_license_valid_until)")
            .order("travel_date")
            .order("departure_time");

        if (result.error && isMissingCompanyVerificationColumn(result.error)) {
            console.warn(
                "Company verification columns are missing from Supabase; loading trips without verification badges.",
                result.error
            );
            result = await supabase
                .from("buses")
                .select("*, companies(name, logo_data)")
                .order("travel_date")
                .order("departure_time");
        }

        return throwIfError(result).map(mapBus);
    }

    function subscribeToBusChanges(onChange, onStatus) {
        return supabase
            .channel("wayline-bus-availability")
            .on("postgres_changes", {
                event: "*",
                schema: "public",
                table: "buses"
            }, onChange)
            .subscribe(onStatus);
    }

    async function loadBookings() {
        const userResult = await supabase.auth.getSession();
        if (userResult.error) throw new Error(userResult.error.message);
        if (userResult.data.session && userResult.data.session.user.email) {
            const result = await supabase.rpc("get_company_bookings");
            return throwIfError(result).map(function(record) { return mapBooking(record, true); });
        }

        return [];
    }

    async function getCompanyProfile(userId) {
        const status = await getCompanyPortalStatus();
        if (!status || !status.company_id) return null;
        activeCompanyId = status.company_id;
        return {
            id: status.company_id,
            name: status.company_name,
            logo_data: status.logo_data || "",
            approval_status: status.approval_status
        };
    }

    async function updateCompanyProfilePicture(logo) {
        const userResult = await supabase.auth.getUser();
        if (userResult.error) throw new Error(userResult.error.message);
        const user = userResult.data.user;
        if (!user) throw new Error("Sign in with an approved company account before updating its picture.");
        const companyId = activeCompanyId || user.id;
        const result = await supabase
            .from("companies")
            .update({ logo_data: logo })
            .eq("id", companyId)
            .select("id")
            .single();
        throwIfError(result);
    }

    async function getCompanyPortalStatus() {
        const result = await supabase.rpc("get_company_portal_status");
        const status = throwIfError(result);
        activeCompanyId = status && status.company_id ? status.company_id : "";
        if (!status || !["owner", "manager"].includes(status.company_role)) return status;
        if (status.submitted_at) {
            const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
            if (assurance.error) throw new Error(assurance.error.message);
            if (assurance.data.currentLevel !== "aal2") {
                status.ebm_mfa_verified = false;
                return status;
            }
        }
        const draftResult = await supabase.rpc("get_company_application_draft");
        return Object.assign({}, status, throwIfError(draftResult), {
            ebm_mfa_verified: Boolean(status.submitted_at)
        });
    }

    function createCompanyDocumentPath(userId, file) {
        const extensionsByType = {
            "application/pdf": "pdf",
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp"
        };
        const extension = extensionsByType[file.type];
        if (!extension || file.size > 10 * 1024 * 1024) {
            throw new Error("Company documents must be PDF, JPG, PNG, or WebP files up to 10 MB.");
        }
        const randomBytes = new Uint8Array(16);
        window.crypto.getRandomValues(randomBytes);
        const fileId = Array.from(randomBytes, function(byte) {
            return byte.toString(16).padStart(2, "0");
        }).join("");
        return userId + "/" + fileId + "." + extension;
    }

    async function saveCompanyApplicationDraft(application, nextStep) {
        const userResult = await supabase.auth.getUser();
        if (userResult.error) throw new Error(userResult.error.message);
        const user = userResult.data.user;
        if (!user) throw new Error("Sign in with your company account before saving application progress.");

        let certificatePath = application.ebmRegistrationCertificatePath || "";
        let uploadedPath = "";
        if (application.ebmCertificate) {
            certificatePath = createCompanyDocumentPath(user.id, application.ebmCertificate);
            const uploadResult = await supabase.storage
                .from("company-documents")
                .upload(certificatePath, application.ebmCertificate, {
                    contentType: application.ebmCertificate.type,
                    upsert: false
                });
            throwIfError(uploadResult);
            uploadedPath = certificatePath;
        }

        try {
            const result = await supabase.rpc("save_company_application_draft", {
                p_application: {
                    company_name: application.companyName,
                    representative_name: application.representativeName,
                    official_email: application.officialEmail,
                    contact_phone: application.contactPhone,
                    company_address: application.companyAddress,
                    company_location: application.companyLocation,
                    rdb_registration_number: application.rdbRegistrationNumber,
                    tin: application.tin,
                    transport_license_number: application.transportLicenseNumber,
                    transport_license_type: application.transportLicenseType,
                    transport_license_issue_date: application.licenseIssueDate,
                    transport_license_expiry_date: application.licenseExpiryDate,
                    allowed_routes_areas: application.allowedRoutesAreas,
                    vat_registered: application.vatRegistered,
                    ticket_tax_category: application.ticketTaxCategory,
                    ebm_device_identifier: application.ebmDeviceIdentifier,
                    rra_registered_business_name: application.rraRegisteredBusinessName,
                    ebm_registration_certificate_path: certificatePath,
                    ebm_owner_confirmation: application.ebmOwnerConfirmation,
                    ebm_credentials: application.ebmCredentials || ""
                },
                p_next_step: nextStep
            });
            const draft = throwIfError(result);
            return draft;
        } catch (error) {
            if (uploadedPath) {
                const cleanupResult = await supabase.storage.from("company-documents").remove([uploadedPath]);
                if (cleanupResult.error) {
                    console.error("Could not remove a temporary company EBM certificate.", cleanupResult.error);
                }
            }
            throw error;
        }
    }

    async function submitCompanyApplication(application) {
        const userResult = await supabase.auth.getUser();
        if (userResult.error) throw new Error(userResult.error.message);
        const user = userResult.data.user;
        if (!user) throw new Error("Sign in with your company account before submitting an application.");
        if (!application.businessDocument || !application.transportLicense ||
            !application.representativeIdDocument) {
            throw new Error("Upload the required company documents before submitting the application.");
        }
        if (!application.renewal && !application.ebmRegistrationCertificatePath) {
            throw new Error("Save your RRA/EBM certificate in Step 4 before submitting the application.");
        }

        const uploadedPaths = [];
        async function uploadDocument(file) {
            if (!file) return null;
            const path = createCompanyDocumentPath(user.id, file);
            const result = await supabase.storage
                .from("company-documents")
                .upload(path, file, { contentType: file.type, upsert: false });
            throwIfError(result);
            uploadedPaths.push(path);
            return path;
        }

        try {
            const businessDocumentPath = await uploadDocument(application.businessDocument);
            const transportLicensePath = await uploadDocument(application.transportLicense);
            const representativeIdDocumentPath = await uploadDocument(application.representativeIdDocument);
            if (application.renewal) {
                const renewalResult = await supabase.rpc("renew_company_licence", {
                    p_rdb_registration_number: application.rdbRegistrationNumber,
                    p_tin: application.tin,
                    p_transport_license_number: application.transportLicenseNumber,
                    p_transport_license_type: application.transportLicenseType,
                    p_transport_license_issue_date: application.licenseIssueDate,
                    p_transport_license_expiry_date: application.licenseExpiryDate,
                    p_allowed_routes_areas: application.allowedRoutesAreas,
                    p_business_document_path: businessDocumentPath,
                    p_transport_license_path: transportLicensePath,
                    p_representative_id_document_path: representativeIdDocumentPath
                });
                return throwIfError(renewalResult);
            }
            const result = await supabase.rpc("submit_company_application_with_ebm", {
                p_application: {
                    company_name: application.companyName,
                    representative_name: application.representativeName,
                    official_email: application.officialEmail,
                    contact_phone: application.contactPhone,
                    company_address: application.companyAddress,
                    company_location: application.companyLocation,
                    rdb_registration_number: application.rdbRegistrationNumber,
                    tin: application.tin,
                    transport_license_number: application.transportLicenseNumber,
                    transport_license_type: application.transportLicenseType,
                    transport_license_issue_date: application.licenseIssueDate,
                    transport_license_expiry_date: application.licenseExpiryDate,
                    allowed_routes_areas: application.allowedRoutesAreas,
                    business_document_path: businessDocumentPath,
                    transport_license_path: transportLicensePath,
                    representative_id_document_path: representativeIdDocumentPath,
                    vat_registered: application.vatRegistered,
                    ticket_tax_category: application.ticketTaxCategory,
                    ebm_device_identifier: application.ebmDeviceIdentifier,
                    rra_registered_business_name: application.rraRegisteredBusinessName,
                    ebm_registration_certificate_path: application.ebmRegistrationCertificatePath,
                    ebm_owner_confirmation: application.ebmOwnerConfirmation,
                    ebm_credentials: application.ebmCredentials || ""
                }
            });
            return throwIfError(result);
        } catch (error) {
            if (uploadedPaths.length) {
                try {
                    const cleanupResult = await supabase.storage.from("company-documents").remove(uploadedPaths);
                    if (cleanupResult.error) {
                        console.error("Could not remove temporary company application documents.", cleanupResult.error);
                    }
                } catch (cleanupError) {
                    console.error("Could not remove temporary company application documents.", cleanupError);
                }
            }
            throw error;
        }
    }

    async function submitCompanyEbmInformation(application) {
        const userResult = await supabase.auth.getUser();
        if (userResult.error) throw new Error(userResult.error.message);
        const user = userResult.data.user;
        if (!user) throw new Error("Sign in with your company account before updating RRA/EBM information.");

        let certificatePath = application.ebmRegistrationCertificatePath || "";
        let uploadedPath = "";
        if (application.ebmCertificate) {
            certificatePath = createCompanyDocumentPath(user.id, application.ebmCertificate);
            const uploadResult = await supabase.storage
                .from("company-documents")
                .upload(certificatePath, application.ebmCertificate, {
                    contentType: application.ebmCertificate.type,
                    upsert: false
                });
            throwIfError(uploadResult);
            uploadedPath = certificatePath;
        }

        try {
            const result = await supabase.rpc("submit_company_ebm_information", {
                p_tin: application.tin,
                p_vat_registered: application.vatRegistered,
                p_ticket_tax_category: application.ticketTaxCategory,
                p_ebm_device_identifier: application.ebmDeviceIdentifier,
                p_rra_registered_business_name: application.rraRegisteredBusinessName,
                p_ebm_registration_certificate_path: certificatePath,
                p_owner_confirmation: application.ebmOwnerConfirmation,
                p_ebm_credentials: application.ebmCredentials || ""
            });
            return throwIfError(result);
        } catch (error) {
            if (uploadedPath) {
                const cleanupResult = await supabase.storage.from("company-documents").remove([uploadedPath]);
                if (cleanupResult.error) {
                    console.error("Could not remove a temporary company EBM certificate.", cleanupResult.error);
                }
            }
            throw error;
        }
    }

    async function isWaylineAdmin() {
        const result = await supabase.rpc("is_wayline_admin");
        return throwIfError(result) === true;
    }

    async function getAdminApplications() {
        const result = await supabase
            .from("company_applications")
            .select("id, company_id, company_name, representative_name, official_email, contact_phone, company_address, company_location, business_registration, rdb_registration_number, tin, transport_license_number, transport_license_type, transport_license_issue_date, transport_license_expiry_date, allowed_routes_areas, business_document_path, transport_license_path, representative_id_document_path, registration_checked, tin_valid, rura_license_valid, documents_match, verification_reviewer_name, verification_date, vat_registered, ticket_tax_category, ebm_device_identifier, rra_registered_business_name, ebm_registration_certificate_path, ebm_owner_confirmed_at, ebm_status, ebm_tin_checked, ebm_device_checked, ebm_business_name_checked, ebm_reviewer_name, ebm_reviewed_at, ebm_review_notes, status, review_notes, submitted_at, updated_at")
            .not("submitted_at", "is", null)
            .order("submitted_at", { ascending: true });
        return throwIfError(result);
    }

    async function getAdminCompanies() {
        const result = await supabase
            .from("companies")
            .select("id, name, approval_status, wayline_verified, transport_license_valid_until")
            .in("approval_status", ["approved", "suspended"])
            .order("name");
        return throwIfError(result);
    }

    async function getAdminActivityLog() {
        const result = await supabase
            .from("company_activity_log")
            .select("id, actor_id, company_id, event_type, record_id, details, created_at")
            .order("created_at", { ascending: false })
            .limit(100);
        return throwIfError(result);
    }

    async function getCompanyDocumentUrl(path) {
        const result = await supabase.storage
            .from("company-documents")
            .createSignedUrl(path, 60, { download: true });
        return throwIfError(result).signedUrl;
    }

    async function reviewCompanyApplication(applicationId, status, notes) {
        const result = await supabase.rpc("review_company_application", {
            p_application_id: applicationId,
            p_status: status,
            p_review_notes: notes
        });
        return throwIfError(result);
    }

    async function setCompanyAccessStatus(companyId, status, reason) {
        const result = await supabase.rpc("set_company_access_status", {
            p_company_id: companyId,
            p_status: status,
            p_reason: reason
        });
        return throwIfError(result);
    }

    async function saveCompanyVerificationChecklist(applicationId, checklist) {
        const result = await supabase.rpc("verify_company_application", {
            p_application_id: applicationId,
            p_registration_checked: checklist.registrationChecked,
            p_tin_valid: checklist.tinValid,
            p_rura_license_valid: checklist.ruraLicenseValid,
            p_documents_match: checklist.documentsMatch
        });
        return throwIfError(result);
    }

    async function reviewCompanyEbmInformation(applicationId, checklist, status, notes) {
        const result = await supabase.rpc("review_company_ebm_information", {
            p_application_id: applicationId,
            p_tin_checked: checklist.tinChecked,
            p_device_checked: checklist.deviceChecked,
            p_business_name_checked: checklist.businessNameChecked,
            p_status: status,
            p_review_note: notes
        });
        return throwIfError(result);
    }

    async function getAdminCompanyReports() {
        const result = await supabase
            .from("company_reports")
            .select("id, company_id, booking_id, category, details, status, review_notes, created_at, reviewed_at")
            .order("created_at", { ascending: false });
        return throwIfError(result);
    }

    async function reviewCompanyReport(reportId, status, notes) {
        const result = await supabase.rpc("review_company_report", {
            p_report_id: reportId,
            p_status: status,
            p_notes: notes
        });
        return throwIfError(result);
    }

    async function setCompanyStaffRole(email, role) {
        const result = await supabase.rpc("set_company_staff_role", {
            p_email: email,
            p_role: role
        });
        return throwIfError(result);
    }

    async function reportBookingCompany(bookingId, category, details) {
        const result = await passengerAuth.rpc("report_booking_company", {
            p_booking_id: bookingId,
            p_category: category,
            p_details: details
        });
        return throwIfError(result);
    }

    async function createSchedule(bus, logo) {
        const userResult = await supabase.auth.getUser();
        if (userResult.error) throw new Error(userResult.error.message);
        const user = userResult.data.user;
        if (!user) throw new Error("Sign in with a company account before adding schedules.");

        const profileUpdate = { name: bus.company };
        if (logo) profileUpdate.logo_data = logo;
        const profileResult = await supabase
            .from("companies")
            .update(profileUpdate)
            .eq("id", activeCompanyId || user.id)
            .select("id")
            .single();
        throwIfError(profileResult);

        const schedule = {
            company_id: activeCompanyId || user.id,
            name: bus.name,
            from_city: bus.from,
            to_city: bus.to,
            travel_date: bus.date,
            departure_time: bus.departureTime,
            total_seats: bus.totalSeats,
            route_distance_km: bus.routeDistanceKm,
            estimated_duration_minutes: bus.estimatedDurationMinutes || null,
            intermediate_stops: bus.intermediateStops || "",
            fare_category: bus.fareCategory
        };
        schedule.plate_number = bus.plateNumber;
        schedule.insurance_expiry = bus.insuranceExpiry;
        schedule.technical_inspection_expiry = bus.technicalInspectionExpiry;
        if (Array.isArray(bus.routeSegments) && bus.routeSegments.length) {
            schedule.route_segments = bus.routeSegments;
        }
        const insertResult = await supabase.from("buses").insert(schedule)
            .select("*, companies(name, logo_data)").single();
        return mapBus(throwIfError(insertResult));
    }

    async function updateSchedule(busId, bus, logo) {
        const userResult = await supabase.auth.getUser();
        if (userResult.error) throw new Error(userResult.error.message);
        const user = userResult.data.user;
        if (!user) throw new Error("Sign in with a company account before updating schedules.");

        const schedule = {
                name: bus.name,
                from_city: bus.from,
                to_city: bus.to,
                travel_date: bus.date,
                departure_time: bus.departureTime,
                total_seats: bus.totalSeats,
                route_distance_km: bus.routeDistanceKm,
                estimated_duration_minutes: bus.estimatedDurationMinutes || null,
                intermediate_stops: bus.intermediateStops || "",
                fare_category: bus.fareCategory
            };
        schedule.plate_number = bus.plateNumber;
        schedule.insurance_expiry = bus.insuranceExpiry;
        schedule.technical_inspection_expiry = bus.technicalInspectionExpiry;
        if (Array.isArray(bus.routeSegments)) schedule.route_segments = bus.routeSegments;
        const result = await supabase
            .from("buses")
            .update(schedule)
            .eq("id", busId)
            .eq("company_id", activeCompanyId || user.id)
            .select("*, companies(name, logo_data)")
            .single();
        const updatedBus = throwIfError(result);

        const profileUpdate = { name: bus.company };
        if (logo) profileUpdate.logo_data = logo;
        const profileResult = await supabase
            .from("companies")
            .update(profileUpdate)
            .eq("id", activeCompanyId || user.id)
            .select("id")
            .single();
        throwIfError(profileResult);
        return mapBus(updatedBus);
    }

    async function setScheduleActive(busId, isActive) {
        const result = await supabase
            .from("buses")
            .update({ is_active: isActive })
            .eq("id", busId)
            .eq("is_cancelled", false)
            .select("id")
            .maybeSingle();
        if (!throwIfError(result)) throw new Error("The schedule was not found or you do not have permission to update it.");
    }

    async function cancelSchedule(busId) {
        const result = await supabase.rpc("cancel_bus_trip", { p_bus_id: busId });
        throwIfError(result);
    }

    async function removeSchedule(busId) {
        const result = await supabase
            .from("buses")
            .delete()
            .eq("id", busId)
            .select("id")
            .maybeSingle();
        if (result.error && result.error.code === "23503") {
            throw new Error("This schedule has ticket records and cannot be removed. Hide it instead to keep those records.");
        }
        if (!throwIfError(result)) throw new Error("The schedule was not found or you do not have permission to remove it.");
    }

    async function createBooking(bus, passengerNames, passengerPhone, seatCount, paymentMethod, origin, destination, idempotencyKey) {
        const names = Array.isArray(passengerNames)
            ? passengerNames.map(function(name) { return String(name).trim(); })
            : [];
        if (names.length !== seatCount || names.some(function(name) {
            return name.length < 1 || name.length > 80;
        })) {
            throw new Error("Enter one passenger name for each seat.");
        }
        if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length < 32 || idempotencyKey.trim().length > 160) {
            throw new Error("A secure booking request key is required. Reload the page and try again.");
        }
        const isFullRoute = !origin || !destination || (
            window.WaylineRouteUtils.normalizeCity(origin) === window.WaylineRouteUtils.normalizeCity(bus.from) &&
            window.WaylineRouteUtils.normalizeCity(destination) === window.WaylineRouteUtils.normalizeCity(bus.to)
        );
        const result = isFullRoute
            ? await supabase.rpc("book_bus", {
                p_bus_id: bus.id,
                p_passenger_name: names[0],
                p_passenger_names: names,
                p_passenger_phone: passengerPhone,
                p_seat_count: seatCount,
                p_payment_method: paymentMethod,
                p_idempotency_key: idempotencyKey.trim()
            })
            : await supabase.rpc("book_bus_segment", {
                p_bus_id: bus.id,
                p_origin_city: origin,
                p_destination_city: destination,
                p_passenger_name: names[0],
                p_passenger_names: names,
                p_passenger_phone: passengerPhone,
                p_seat_count: seatCount,
                p_payment_method: paymentMethod,
                p_idempotency_key: idempotencyKey.trim()
            });
        const booking = throwIfError(result);
        return Object.assign(mapBooking(booking, false), {
            company: bus.company,
            logo: bus.logo
        });
    }

    async function sendPassengerBookingOtp(phone) {
        const result = await passengerAuth.auth.signInWithOtp({
            phone: phone,
            options: { shouldCreateUser: true }
        });
        throwIfError(result);
    }

    async function verifyPassengerBookingOtp(phone, token) {
        const result = await passengerAuth.auth.verifyOtp({
            phone: phone,
            token: token,
            type: "sms"
        });
        return throwIfError(result);
    }

    async function findPassengerBooking(reference) {
        const result = await passengerAuth.rpc("get_my_booking_by_reference", {
            p_reference: reference
        });
        return throwIfError(result).map(function(record) { return mapBooking(record, false); });
    }

    async function clearPassengerBookingSession() {
        const result = await passengerAuth.auth.signOut({ scope: "local" });
        throwIfError(result);
    }

    async function cancelPassengerBooking(reference) {
        const cleanReference = String(reference || "").trim().toUpperCase();
        if (!/^WL-[A-Z0-9]{12}$/.test(cleanReference) && !/^[A-F0-9]{8,32}$/.test(cleanReference)) {
            throw new Error("Enter a valid booking reference.");
        }
        const result = await passengerAuth.rpc("cancel_booking_by_verified_passenger", {
            p_reference: cleanReference,
            p_idempotency_key: null
        });
        return throwIfError(result);
    }

    async function signIn(email, password) {
        const normalizedEmail = normalizeEmail(email);
        if (!isValidEmail(normalizedEmail)) throw new Error("Enter a valid email address.");
        const result = await supabase.auth.signInWithPassword({ email: normalizedEmail, password: password });
        return throwIfError(result);
    }

    async function sendPasswordRecovery(email) {
        const normalizedEmail = normalizeEmail(email);
        if (!isValidEmail(normalizedEmail)) throw new Error("Enter a valid email address.");
        const result = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
            redirectTo: getAuthRedirectUrl()
        });
        throwIfError(result);
    }

    async function updatePassword(password) {
        const passwordError = getPasswordValidationError(password);
        if (passwordError) throw new Error(passwordError);
        const result = await supabase.auth.updateUser({ password: password });
        return throwIfError(result);
    }

    async function signUp(email, password) {
        const normalizedEmail = normalizeEmail(email);
        if (!isValidEmail(normalizedEmail)) throw new Error("Enter a valid company email address.");
        const passwordError = getPasswordValidationError(password);
        if (passwordError) throw new Error(passwordError);
        const result = await supabase.auth.signUp({
            email: normalizedEmail,
            password: password,
            options: {
                data: { company_name: "Company application" },
                emailRedirectTo: getAuthRedirectUrl()
            }
        });
        return throwAuthError(result);
    }

    async function resendSignupConfirmation(email) {
        const normalizedEmail = normalizeEmail(email);
        if (!isValidEmail(normalizedEmail)) throw new Error("Enter a valid company email address.");
        const result = await supabase.auth.resend({
            type: "signup",
            email: normalizedEmail,
            options: {
                emailRedirectTo: getAuthRedirectUrl()
            }
        });
        return throwAuthError(result);
    }

    async function signOut() {
        const result = await supabase.auth.signOut();
        throwIfError(result);
    }

    window.WaylineDatabase = {
        open: function() { return supabase; },
        loadBuses: loadBuses,
        subscribeToBusChanges: subscribeToBusChanges,
        loadBookings: loadBookings,
        getCompanyProfile: getCompanyProfile,
        updateCompanyProfilePicture: updateCompanyProfilePicture,
        getCompanyPortalStatus: getCompanyPortalStatus,
        saveCompanyApplicationDraft: saveCompanyApplicationDraft,
        submitCompanyApplication: submitCompanyApplication,
        submitCompanyEbmInformation: submitCompanyEbmInformation,
        isWaylineAdmin: isWaylineAdmin,
        getAdminApplications: getAdminApplications,
        getAdminCompanies: getAdminCompanies,
        getAdminActivityLog: getAdminActivityLog,
        getCompanyDocumentUrl: getCompanyDocumentUrl,
        reviewCompanyApplication: reviewCompanyApplication,
        setCompanyAccessStatus: setCompanyAccessStatus,
        saveCompanyVerificationChecklist: saveCompanyVerificationChecklist,
        reviewCompanyEbmInformation: reviewCompanyEbmInformation,
        getAdminCompanyReports: getAdminCompanyReports,
        reviewCompanyReport: reviewCompanyReport,
        setCompanyStaffRole: setCompanyStaffRole,
        reportBookingCompany: reportBookingCompany,
        createSchedule: createSchedule,
        updateSchedule: updateSchedule,
        setScheduleActive: setScheduleActive,
        cancelSchedule: cancelSchedule,
        removeSchedule: removeSchedule,
        createBooking: createBooking,
        sendPassengerBookingOtp: sendPassengerBookingOtp,
        verifyPassengerBookingOtp: verifyPassengerBookingOtp,
        findPassengerBooking: findPassengerBooking,
        clearPassengerBookingSession: clearPassengerBookingSession,
        cancelPassengerBooking: cancelPassengerBooking,
        isValidEmail: isValidEmail,
        getPasswordValidationError: getPasswordValidationError,
        signIn: signIn,
        sendPasswordRecovery: sendPasswordRecovery,
        updatePassword: updatePassword,
        signUp: signUp,
        resendSignupConfirmation: resendSignupConfirmation,
        signOut: signOut
    };
})();
