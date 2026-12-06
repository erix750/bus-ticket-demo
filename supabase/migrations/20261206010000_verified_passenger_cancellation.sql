ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
    ADD COLUMN IF NOT EXISTS cancellation_reason text;

CREATE OR REPLACE FUNCTION public.cancel_booking_by_verified_passenger(
    p_reference text,
    p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    clean_reference text := upper(btrim(coalesce(p_reference, '')));
    verified_phone text := auth.jwt() ->> 'phone';
    selected_booking public.bookings%rowtype;
    selected_bus public.buses%rowtype;
BEGIN
    IF auth.uid() IS NULL OR verified_phone IS NULL THEN
        RAISE EXCEPTION 'Verify your phone number before cancelling a booking.';
    END IF;
    IF clean_reference = '' THEN
        RAISE EXCEPTION 'Enter a valid booking reference.';
    END IF;

    SELECT * INTO selected_booking
      FROM public.bookings
     WHERE passenger_phone = verified_phone
       AND (
            booking_reference = clean_reference
            OR upper(left(replace(id::text, '-', ''), char_length(clean_reference))) = clean_reference
       )
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No booking matching this reference was found for the verified phone number.';
    END IF;

    IF selected_booking.cancelled THEN
        RETURN jsonb_build_object(
            'id', selected_booking.id,
            'booking_reference', selected_booking.booking_reference,
            'cancelled', true,
            'released_seats', 0,
            'already_cancelled', true
        );
    END IF;

    SELECT * INTO selected_bus
      FROM public.buses
     WHERE id = selected_booking.bus_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'The trip could not be found.';
    END IF;
    IF selected_bus.travel_date + selected_bus.departure_time <=
       (pg_catalog.now() AT TIME ZONE 'Africa/Kigali') THEN
        RAISE EXCEPTION 'A booking cannot be cancelled after departure.';
    END IF;

    UPDATE public.bookings
       SET cancelled = true,
           cancelled_at = coalesce(cancelled_at, pg_catalog.now()),
           cancellation_reason = coalesce(cancellation_reason, 'passenger')
     WHERE id = selected_booking.id;

    UPDATE public.buses
       SET available_seats = least(total_seats, available_seats + selected_booking.seat_count)
     WHERE id = selected_bus.id;

    RETURN jsonb_build_object(
        'id', selected_booking.id,
        'booking_reference', selected_booking.booking_reference,
        'cancelled', true,
        'released_seats', selected_booking.seat_count,
        'already_cancelled', false
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_booking_by_verified_passenger(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking_by_verified_passenger(text, text) TO authenticated;

-- Direct booking calls without an idempotency key must not create reservations.
-- Revoke legacy signatures only if this installation actually has them.
DO $$
BEGIN
    IF to_regprocedure('public.book_bus(uuid,text,text[],text,integer,text)') IS NOT NULL THEN
        EXECUTE 'REVOKE EXECUTE ON FUNCTION public.book_bus(uuid,text,text[],text,integer,text) FROM PUBLIC, anon, authenticated';
    END IF;
    IF to_regprocedure('public.book_bus_segment(uuid,text,text,text,text[],text,integer,text)') IS NOT NULL THEN
        EXECUTE 'REVOKE EXECUTE ON FUNCTION public.book_bus_segment(uuid,text,text,text,text[],text,integer,text) FROM PUBLIC, anon, authenticated';
    END IF;
END;
$$;
