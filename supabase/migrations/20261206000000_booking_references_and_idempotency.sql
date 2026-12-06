ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS booking_reference text,
    ADD COLUMN IF NOT EXISTS idempotency_key text;

ALTER TABLE public.bookings
    DROP CONSTRAINT IF EXISTS bookings_booking_reference_format_check,
    DROP CONSTRAINT IF EXISTS bookings_idempotency_key_format_check;

ALTER TABLE public.bookings
    ADD CONSTRAINT bookings_booking_reference_format_check
        CHECK (booking_reference IS NULL OR booking_reference ~ '^WL-[A-Z0-9]{12}$'),
    ADD CONSTRAINT bookings_idempotency_key_format_check
        CHECK (idempotency_key IS NULL OR char_length(btrim(idempotency_key)) BETWEEN 32 AND 160);

CREATE UNIQUE INDEX IF NOT EXISTS bookings_booking_reference_unique_idx
    ON public.bookings (booking_reference)
    WHERE booking_reference IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS bookings_idempotency_key_unique_idx
    ON public.bookings (idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_booking_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    candidate text;
BEGIN
    IF NEW.booking_reference IS NOT NULL THEN
        NEW.booking_reference := upper(btrim(NEW.booking_reference));
        RETURN NEW;
    END IF;

    LOOP
        candidate := 'WL-' || upper(substring(replace(pg_catalog.gen_random_uuid()::text, '-', '') FROM 1 FOR 12));
        IF NOT EXISTS (
            SELECT 1 FROM public.bookings WHERE booking_reference = candidate
        ) THEN
            NEW.booking_reference := candidate;
            RETURN NEW;
        END IF;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.generate_booking_reference() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_generate_reference ON public.bookings;
CREATE TRIGGER bookings_generate_reference
BEFORE INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.generate_booking_reference();

DO $$
DECLARE
    booking_record record;
    candidate text;
BEGIN
    FOR booking_record IN
        SELECT id FROM public.bookings WHERE booking_reference IS NULL ORDER BY created_at, id
    LOOP
        LOOP
            candidate := 'WL-' || upper(substring(replace(pg_catalog.gen_random_uuid()::text, '-', '') FROM 1 FOR 12));
            EXIT WHEN NOT EXISTS (
                SELECT 1 FROM public.bookings WHERE booking_reference = candidate
            );
        END LOOP;
        UPDATE public.bookings
           SET booking_reference = candidate
         WHERE id = booking_record.id;
    END LOOP;
END;
$$;

ALTER TABLE public.bookings
    ALTER COLUMN booking_reference SET NOT NULL;

CREATE OR REPLACE FUNCTION public.book_bus(
    p_bus_id uuid,
    p_passenger_name text,
    p_passenger_names text[],
    p_passenger_phone text,
    p_seat_count integer,
    p_payment_method text,
    p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    clean_key text := btrim(coalesce(p_idempotency_key, ''));
    existing_booking public.bookings%rowtype;
    created_booking jsonb;
    booking_id uuid;
    clean_names text[];
BEGIN
    IF char_length(clean_key) NOT BETWEEN 32 AND 160 THEN
        RAISE EXCEPTION 'A secure booking request key is required.';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(0, pg_catalog.hashtext(clean_key));

    SELECT * INTO existing_booking
      FROM public.bookings
     WHERE idempotency_key = clean_key
     LIMIT 1;

    IF FOUND THEN
        IF existing_booking.bus_id <> p_bus_id
            OR existing_booking.passenger_phone <> (
                CASE
                    WHEN btrim(p_passenger_phone) ~ '^0[0-9]{9}$'
                        THEN '+250' || substring(btrim(p_passenger_phone) FROM 2)
                    WHEN btrim(p_passenger_phone) ~ '^250[0-9]{9}$'
                        THEN '+' || btrim(p_passenger_phone)
                    ELSE btrim(p_passenger_phone)
                END
            )
            OR existing_booking.seat_count <> p_seat_count
        THEN
            RAISE EXCEPTION 'This booking request key was already used for different booking details.';
        END IF;

        RETURN (
            SELECT to_jsonb(existing_row)
                || jsonb_build_object(
                    'company_name', companies.name,
                    'passenger_names', coalesce(existing_row.passenger_names,
                        array_fill(existing_row.passenger_name, ARRAY[existing_row.seat_count])),
                    'idempotent_replay', true
                )
            FROM public.bookings existing_row
            JOIN public.buses buses ON buses.id = existing_row.bus_id
            JOIN public.companies companies ON companies.id = buses.company_id
            WHERE existing_row.id = existing_booking.id
        );
    END IF;

    IF p_passenger_names IS NULL
        OR cardinality(p_passenger_names) <> p_seat_count
        OR EXISTS (
            SELECT 1 FROM unnest(p_passenger_names) name
            WHERE char_length(btrim(name)) NOT BETWEEN 1 AND 80
        ) THEN
        RAISE EXCEPTION 'Enter one passenger name of 1 to 80 characters for each seat.';
    END IF;

    SELECT array_agg(btrim(name) ORDER BY ordinality)
      INTO clean_names
      FROM unnest(p_passenger_names) WITH ORDINALITY AS names(name, ordinality);

    IF to_regprocedure('public.book_bus(uuid,text,text[],text,integer,text)') IS NOT NULL THEN
        created_booking := public.book_bus(
            p_bus_id,
            clean_names[1],
            clean_names,
            p_passenger_phone,
            p_seat_count,
            p_payment_method
        );
    ELSIF to_regprocedure('public.book_bus(uuid,text,text,integer,text)') IS NOT NULL THEN
        created_booking := public.book_bus(
            p_bus_id,
            clean_names[1],
            p_passenger_phone,
            p_seat_count,
            p_payment_method
        );
    ELSE
        RAISE EXCEPTION 'The base booking RPC is missing. Apply the Wayline base schema migration first.';
    END IF;
    booking_id := (created_booking ->> 'id')::uuid;

    UPDATE public.bookings
       SET idempotency_key = clean_key
     WHERE id = booking_id;

    RETURN (
        SELECT to_jsonb(created_row)
            || jsonb_build_object(
                'company_name', companies.name,
                'passenger_names', coalesce(created_row.passenger_names,
                    array_fill(created_row.passenger_name, ARRAY[created_row.seat_count])),
                'idempotent_replay', false
            )
        FROM public.bookings created_row
        JOIN public.buses buses ON buses.id = created_row.bus_id
        JOIN public.companies companies ON companies.id = buses.company_id
        WHERE created_row.id = booking_id
    );
END;
$$;
REVOKE ALL ON FUNCTION public.book_bus(uuid, text, text[], text, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_bus(uuid, text, text[], text, integer, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.book_bus_segment(
    p_bus_id uuid,
    p_origin_city text,
    p_destination_city text,
    p_passenger_name text,
    p_passenger_names text[],
    p_passenger_phone text,
    p_seat_count integer,
    p_payment_method text,
    p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    clean_key text := btrim(coalesce(p_idempotency_key, ''));
    existing_booking public.bookings%rowtype;
    created_booking jsonb;
    booking_id uuid;
    clean_names text[];
BEGIN
    IF char_length(clean_key) NOT BETWEEN 32 AND 160 THEN
        RAISE EXCEPTION 'A secure booking request key is required.';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(0, pg_catalog.hashtext(clean_key));

    SELECT * INTO existing_booking
      FROM public.bookings
     WHERE idempotency_key = clean_key
     LIMIT 1;

    IF FOUND THEN
        IF existing_booking.bus_id <> p_bus_id
            OR existing_booking.passenger_phone <> (
                CASE
                    WHEN btrim(p_passenger_phone) ~ '^0[0-9]{9}$'
                        THEN '+250' || substring(btrim(p_passenger_phone) FROM 2)
                    WHEN btrim(p_passenger_phone) ~ '^250[0-9]{9}$'
                        THEN '+' || btrim(p_passenger_phone)
                    ELSE btrim(p_passenger_phone)
                END
            )
            OR existing_booking.seat_count <> p_seat_count
        THEN
            RAISE EXCEPTION 'This booking request key was already used for different booking details.';
        END IF;

        RETURN (
            SELECT to_jsonb(existing_row)
                || jsonb_build_object(
                    'company_name', companies.name,
                    'passenger_names', coalesce(existing_row.passenger_names,
                        array_fill(existing_row.passenger_name, ARRAY[existing_row.seat_count])),
                    'idempotent_replay', true
                )
            FROM public.bookings existing_row
            JOIN public.buses buses ON buses.id = existing_row.bus_id
            JOIN public.companies companies ON companies.id = buses.company_id
            WHERE existing_row.id = existing_booking.id
        );
    END IF;

    IF p_passenger_names IS NULL
        OR cardinality(p_passenger_names) <> p_seat_count
        OR EXISTS (
            SELECT 1 FROM unnest(p_passenger_names) name
            WHERE char_length(btrim(name)) NOT BETWEEN 1 AND 80
        ) THEN
        RAISE EXCEPTION 'Enter one passenger name of 1 to 80 characters for each seat.';
    END IF;

    SELECT array_agg(btrim(name) ORDER BY ordinality)
      INTO clean_names
      FROM unnest(p_passenger_names) WITH ORDINALITY AS names(name, ordinality);

    IF to_regprocedure('public.book_bus_segment(uuid,text,text,text,text[],text,integer,text)') IS NOT NULL THEN
        created_booking := public.book_bus_segment(
            p_bus_id,
            p_origin_city,
            p_destination_city,
            clean_names[1],
            clean_names,
            p_passenger_phone,
            p_seat_count,
            p_payment_method
        );
    ELSIF to_regprocedure('public.book_bus_segment(uuid,text,text,text,text,integer,text)') IS NOT NULL THEN
        created_booking := public.book_bus_segment(
            p_bus_id,
            p_origin_city,
            p_destination_city,
            clean_names[1],
            p_passenger_phone,
            p_seat_count,
            p_payment_method
        );
    ELSE
        RAISE EXCEPTION 'The base segment booking RPC is missing. Apply the Wayline route migration first.';
    END IF;
    booking_id := (created_booking ->> 'id')::uuid;

    UPDATE public.bookings
       SET idempotency_key = clean_key
     WHERE id = booking_id;

    RETURN (
        SELECT to_jsonb(created_row)
            || jsonb_build_object(
                'company_name', companies.name,
                'passenger_names', coalesce(created_row.passenger_names,
                    array_fill(created_row.passenger_name, ARRAY[created_row.seat_count])),
                'idempotent_replay', false
            )
        FROM public.bookings created_row
        JOIN public.buses buses ON buses.id = created_row.bus_id
        JOIN public.companies companies ON companies.id = buses.company_id
        WHERE created_row.id = booking_id
    );
END;
$$;
REVOKE ALL ON FUNCTION public.book_bus_segment(uuid, text, text, text, text[], text, integer, text, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_bus_segment(uuid, text, text, text, text[], text, integer, text, text)
    TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_booking_by_reference(p_reference text)
RETURNS setof jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    clean_reference text := upper(trim(coalesce(p_reference, '')));
    verified_phone text := auth.jwt() ->> 'phone';
BEGIN
    IF auth.uid() IS NULL OR verified_phone IS NULL THEN
        RAISE EXCEPTION 'Verify your booking phone number to continue.';
    END IF;
    IF clean_reference !~ '^WL-[A-Z0-9]{12}$'
       AND clean_reference !~ '^[0-9A-F]{8,32}$' THEN
        RAISE EXCEPTION 'Enter a valid booking reference.';
    END IF;

    RETURN QUERY
    SELECT jsonb_build_object(
        'id', bookings.id,
        'booking_reference', bookings.booking_reference,
        'passenger_name', bookings.passenger_name,
        'passenger_names', coalesce(bookings.passenger_names,
            array_fill(bookings.passenger_name, ARRAY[bookings.seat_count])),
        'bus_name', bookings.bus_name,
        'company_name', companies.name,
        'from_city', bookings.from_city,
        'to_city', bookings.to_city,
        'travel_date', bookings.travel_date,
        'departure_time', bookings.departure_time,
        'estimated_duration_minutes', bookings.estimated_duration_minutes,
        'intermediate_stops', bookings.intermediate_stops,
        'seat_count', bookings.seat_count,
        'base_fare', bookings.base_fare,
        'platform_fee', bookings.platform_fee,
        'total_fare', bookings.total_fare,
        'payment_method', bookings.payment_method,
        'payment_status', bookings.payment_status,
        'cancelled', bookings.cancelled,
        'reservation_expires_at', bookings.reservation_expires_at,
        'expired_at', bookings.expired_at
    )
      FROM public.bookings
      JOIN public.buses ON buses.id = bookings.bus_id
      JOIN public.companies ON companies.id = buses.company_id
     WHERE bookings.passenger_phone = verified_phone
       AND (
            (clean_reference ~ '^WL-' AND bookings.booking_reference = clean_reference)
            OR (
                clean_reference !~ '^WL-'
                AND upper(left(replace(bookings.id::text, '-', ''), char_length(clean_reference))) = clean_reference
            )
       )
     ORDER BY bookings.created_at DESC
     LIMIT 10;
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_booking_by_reference(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_booking_by_reference(text) TO authenticated;
