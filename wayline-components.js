(function() {
    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function icon(name, className) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", className || "wayline-bus-card__icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "1.8");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", name === "pin"
            ? "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z M12 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"
            : name === "clock"
                ? "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M12 6v6l4 2"
                : "M5 12h14 M13 5l7 7-7 7");
        svg.appendChild(path);
        return svg;
    }

    function detail(iconName, text) {
        const row = element("p", "wayline-bus-card__detail");
        row.append(icon(iconName), element("span", "", text));
        return row;
    }

    function button(variant, text, href) {
        const node = href ? element("a", "button button-" + variant, text) : element("button", "button button-" + variant, text);
        if (href) node.href = href;
        else node.type = "button";
        return node;
    }

    function createPriceBadge(text) {
        return element("span", "price-badge", text);
    }

    function createBusCard(bus, onBook) {
        const card = element("article", "wayline-bus-card");
        card.dataset.busId = bus.id || "";

        const image = element("img", "wayline-bus-card__image");
        image.src = bus.image || bus.logo || "assets/wayline-feature-bus.jpg";
        image.alt = bus.imageAlt || (bus.name || "Bus") + " on the road";
        image.loading = "lazy";
        image.onerror = function() {
            image.onerror = null;
            image.src = "assets/wayline-feature-bus.jpg";
        };

        const content = element("div", "wayline-bus-card__content");
        if (bus.company) content.appendChild(element("p", "wayline-bus-card__operator", bus.company));
        const route = element("p", "wayline-bus-card__detail");
        route.append(icon("pin"), element("span", "", bus.from), icon("arrow"), element("span", "", bus.to));
        content.append(
            element("h3", "wayline-bus-card__title", bus.name || bus.company || "Bus"),
            route,
            detail("clock", bus.departureTime + (bus.date ? " · " + bus.date : ""))
        );

        const bottom = element("div", "wayline-bus-card__bottom");
        const price = createPriceBadge(bus.fareLabel || Number(bus.fare).toLocaleString() + " RWF");
        price.setAttribute("aria-label", "Fare " + price.textContent);
        bottom.appendChild(price);

        const action = button("primary", bus.actionLabel || "Book Now");
        action.disabled = typeof onBook !== "function" && bus.bookable !== true;
        if (bus.id) action.dataset.busId = bus.id;
        if (bus.actionClass) action.classList.add(bus.actionClass);
        if (onBook) action.addEventListener("click", onBook);
        bottom.appendChild(action);
        content.appendChild(bottom);
        card.append(image, content);
        return card;
    }

    function createSectionTitle(title, eyebrow) {
        const heading = element("h2", "section-title", title);
        heading.setAttribute("data-eyebrow", eyebrow || "");
        return heading;
    }

    function createNavBar(header) {
        if (!header || !header.matches(".site-header")) {
            throw new TypeError("Wayline NavBar requires a .site-header element.");
        }
        header.dataset.waylineComponent = "NavBar";
        return header;
    }

    window.WaylineUI = Object.freeze({
        createBusCard: createBusCard,
        createPriceBadge: createPriceBadge,
        createSectionTitle: createSectionTitle,
        createNavBar: createNavBar,
        PrimaryButton: function(text, href) { return button("primary", text, href); },
        SecondaryButton: function(text, href) { return button("secondary", text, href); },
        OutlineButton: function(text, href) { return button("outline", text, href); },
        BusCard: createBusCard,
        PriceBadge: createPriceBadge,
        SectionTitle: createSectionTitle,
        NavBar: createNavBar
    });
})();
