(function () {
  "use strict";

  const splashOverlay = document.getElementById("waylineSplash");
  if (splashOverlay) {
    let alreadyPlayed = false;
    try {
      alreadyPlayed = sessionStorage.getItem("waylineIntroPlayed") === "1";
      if (!alreadyPlayed) {
        sessionStorage.setItem("waylineIntroPlayed", "1");
      }
    } catch (error) {
      console.error("Could not access the Wayline splash session flag.", error);
    }

    if (alreadyPlayed) {
      splashOverlay.remove();
      document.body.classList.remove("splash-active");
    } else {
      const finishSplash = function () {
        splashOverlay.remove();
        document.body.classList.remove("splash-active");
      };
      const skipButton = splashOverlay.querySelector(".splash-skip");

      splashOverlay.addEventListener("animationend", function (event) {
        if (
          event.target === splashOverlay &&
          (event.animationName === "wayline-splash-exit" ||
            event.animationName === "wayline-splash-reduced-exit")
        ) {
          finishSplash();
        }
      });
      if (skipButton) {
        skipButton.addEventListener("click", finishSplash);
      }
      splashOverlay.classList.add("is-playing");
    }
  }

  const routeViews = {
    home: "home",
    buses: "buses",
    booking: "booking",
    routes: "routes",
    about: "about",
    contact: "contact",
    signin: "partners",
    partners: "partners",
    company: "company",
    help: "help",
    legal: "legal",
  };
  const pageViews = Array.from(
    document.querySelectorAll("[data-page-view]"),
  );
  const homeCards = document.getElementById("homeRouteHighlights");
  const busesCards = document.getElementById("busesPageHighlights");
  const busesPrevious = document.getElementById("busesPrevious");
  const busesNext = document.getElementById("busesNext");
  const busesPageStatus = document.getElementById("busesPageStatus");
  const legalPage = document.querySelector(".legal-page-content");
  const legalDocumentView = document.getElementById("legalDocumentView");
  const legalDocumentStatus = document.getElementById("legalDocumentStatus");
  const legalDocumentContent = document.getElementById("legalDocumentContent");
  const aboutFeatures = document.querySelector("#aboutPage .landing-features");
  const aboutFlow = document.querySelector("#aboutPage .passenger-flow");
  const aboutPrevious = document.getElementById("aboutPrevious");
  const aboutNext = document.getElementById("aboutNext");
  const aboutPageStatus = document.getElementById("aboutPageStatus");
  const searchResults = document.getElementById("searchResults");
  const searchResultsPagination = document.getElementById(
    "searchResultsPagination",
  );
  const searchResultsPrevious = document.getElementById(
    "searchResultsPrevious",
  );
  const searchResultsNext = document.getElementById("searchResultsNext");
  const searchResultsPageStatus = document.getElementById(
    "searchResultsPageStatus",
  );
  let busesPageIndex = 0;
  let aboutPageIndex = 0;
  let searchResultsPageIndex = 0;
  let pendingBusType = "";
  let busesCardsObserver;
  let searchResultsObserver;
  const legalDocuments = {
    privacy: { file: "privacy-policy.html", title: "Privacy Policy" },
    terms: { file: "terms-and-conditions.html", title: "Terms of Service" },
    cancellation: {
      file: "cancellation-policy.html",
      title: "Cancellation Policy",
    },
  };
  const legalDocumentCache = new Map();

  function renderLegalDocument(params) {
    if (!legalPage || !legalDocumentView || !legalDocumentContent) return;
    const slug = params.get("doc") || (
      document.documentElement.dataset.route === "legal" &&
      window.matchMedia("(max-width: 899px)").matches
        ? "privacy"
        : ""
    );
    function currentDocumentSlug() {
      const currentRoute = parseHash(window.location.hash);
      if (currentRoute.route !== "legal") return "";
      return currentRoute.params.get("doc") || (
        window.matchMedia("(max-width: 899px)").matches ? "privacy" : ""
      );
    }

    const documentInfo = Object.prototype.hasOwnProperty.call(
      legalDocuments,
      slug,
    )
      ? legalDocuments[slug]
      : null;
    legalPage.classList.toggle("has-legal-document", Boolean(documentInfo));
    legalDocumentView.hidden = !documentInfo;
    document.querySelectorAll("[data-legal-doc]").forEach(function (link) {
      const active = Boolean(documentInfo) && link.dataset.legalDoc === slug;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    if (!documentInfo) {
      legalDocumentContent.replaceChildren();
      if (legalDocumentStatus) {
        legalDocumentStatus.hidden = true;
        legalDocumentStatus.textContent = "";
      }
      return;
    }

    function renderDocument(html) {
      if (currentDocumentSlug() !== slug) return;
      const parsed = new DOMParser().parseFromString(html, "text/html");
      const source = parsed.querySelector(".policy-panel");
      if (!source) {
        throw new Error("The document content is missing.");
      }
      legalDocumentContent.replaceChildren(
        ...Array.from(source.childNodes, function (node) {
          return document.importNode(node, true);
        }),
      );
      legalDocumentContent.querySelectorAll("a[href]").forEach(function (link) {
        const href = link.getAttribute("href").toLowerCase();
        const linkedDocument = Object.keys(legalDocuments).find(function (key) {
          return legalDocuments[key].file === href;
        });
        if (linkedDocument) {
          link.href = buildHash("legal", { doc: linkedDocument });
          link.dataset.route = "legal";
        }
      });
      if (legalDocumentStatus) {
        legalDocumentStatus.hidden = true;
        legalDocumentStatus.textContent = "";
      }
    }

    legalDocumentContent.replaceChildren();
    if (legalDocumentStatus) {
      legalDocumentStatus.hidden = false;
      legalDocumentStatus.textContent = "Loading " + documentInfo.title + "...";
    }
    if (legalDocumentCache.has(slug)) {
      renderDocument(legalDocumentCache.get(slug));
      return;
    }

    fetch(documentInfo.file)
      .then(function (response) {
        if (!response.ok) {
          throw new Error(response.status + " " + response.statusText);
        }
        return response.text();
      })
      .then(function (html) {
        legalDocumentCache.set(slug, html);
        renderDocument(html);
      })
      .catch(function (error) {
        if (currentDocumentSlug() !== slug) return;
        if (legalDocumentStatus) {
          legalDocumentStatus.hidden = false;
          legalDocumentStatus.textContent =
            "Could not load " + documentInfo.title + ": " + error.message;
        }
      });
  }

  function updateAboutPage() {
    if (!aboutFeatures || !aboutFlow) return;
    aboutFeatures.hidden = aboutPageIndex !== 0;
    aboutFlow.hidden = aboutPageIndex !== 1;
    if (aboutPrevious) aboutPrevious.disabled = aboutPageIndex === 0;
    if (aboutNext) aboutNext.disabled = aboutPageIndex === 1;
    if (aboutPageStatus) {
      aboutPageStatus.textContent = "Page " + (aboutPageIndex + 1) + " of 2";
    }
  }

  function normalizeRoute(route) {
    const normalized = String(route || "home")
      .trim()
      .toLowerCase()
      .replace(/^\/+/, "");
    return Object.prototype.hasOwnProperty.call(routeViews, normalized)
      ? normalized
      : "home";
  }

  function parseHash(hash) {
    const value = String(hash || "").replace(/^#/, "");
    if (!value.startsWith("/")) {
      return {
        route: normalizeRoute(value.split("?")[0]),
        params: new URLSearchParams(value.split("?")[1] || ""),
      };
    }

    const routeAndQuery = value.slice(1);
    const queryIndex = routeAndQuery.indexOf("?");
    const route = queryIndex === -1
      ? routeAndQuery
      : routeAndQuery.slice(0, queryIndex);
    const query = queryIndex === -1
      ? ""
      : routeAndQuery.slice(queryIndex + 1);
    return { route: normalizeRoute(route), params: new URLSearchParams(query) };
  }

  function updateBusesPager() {
    if (!homeCards || !busesCards) return;
    const originalCards = Array.from(homeCards.children).filter(function (item) {
      return item.matches(".available-trip-card");
    });
    const copiedCards = Array.from(busesCards.children);
    const pageCount = Math.max(1, Math.ceil(originalCards.length / 3));
    busesPageIndex = Math.min(busesPageIndex, pageCount - 1);

    originalCards.forEach(function (card, index) {
      card.hidden = index >= 3;
    });
    copiedCards.forEach(function (card, index) {
      card.hidden =
        index < busesPageIndex * 3 || index >= (busesPageIndex + 1) * 3;
    });

    if (busesPrevious) busesPrevious.disabled = busesPageIndex === 0;
    if (busesNext) busesNext.disabled = busesPageIndex >= pageCount - 1;
    if (busesPageStatus) {
      busesPageStatus.textContent =
        "Page " + (busesPageIndex + 1) + " of " + pageCount;
    }
  }

  function syncBusCards() {
    if (!homeCards || !busesCards) return;
    const cards = Array.from(homeCards.children)
      .filter(function (item) {
        return item.matches(".available-trip-card");
      })
      .map(function (item) {
        return item.cloneNode(true);
      });
    busesCards.replaceChildren.apply(busesCards, cards);
    updateBusesPager();
    if (pendingBusType) tryPendingBusType();
  }

  function tryPendingBusType() {
    if (!pendingBusType || !window.WaylineBookingNavigation) return;
    if (window.WaylineBookingNavigation.selectType(pendingBusType)) {
      pendingBusType = "";
    }
  }

  function updateSearchResultsPager() {
    if (!searchResults) return;
    const results = Array.from(searchResults.children).filter(function (item) {
      return item.matches(".result-card");
    });
    const pageCount = Math.max(1, Math.ceil(results.length / 3));
    searchResultsPageIndex = Math.min(searchResultsPageIndex, pageCount - 1);
    results.forEach(function (result, index) {
      result.hidden =
        index < searchResultsPageIndex * 3 ||
        index >= (searchResultsPageIndex + 1) * 3;
    });

    if (searchResultsPagination) {
      searchResultsPagination.hidden = results.length <= 3;
    }
    if (searchResultsPrevious) {
      searchResultsPrevious.disabled = searchResultsPageIndex === 0;
    }
    if (searchResultsNext) {
      searchResultsNext.disabled =
        searchResultsPageIndex >= pageCount - 1;
    }
    if (searchResultsPageStatus) {
      searchResultsPageStatus.textContent =
        "Page " + (searchResultsPageIndex + 1) + " of " + pageCount;
    }
  }

  function showPage(route) {
    const viewName = routeViews[route];
    const enteringPartnerView =
      route === "partners" &&
      !pageViews.some(function (view) {
        return view.dataset.pageView === "partners" && !view.hidden;
      });
    pageViews.forEach(function (view) {
      const active = view.dataset.pageView === viewName;
      view.hidden = !active;
      view.classList.toggle("is-active", active);
    });
    if (enteringPartnerView) {
      const partnerCard = document.querySelector(".partner-auth-card");
      if (partnerCard) {
        partnerCard.scrollTop = 0;
        requestAnimationFrame(function () {
          partnerCard.scrollTop = 0;
        });
      }
    }
    if (route === "about") {
      aboutPageIndex = 0;
      updateAboutPage();
    }

    document.querySelectorAll("[data-route], [data-page-link]").forEach(
      function (link) {
        const linkRoute = normalizeRoute(
          link.dataset.route || link.dataset.pageLink,
        );
        const active = linkRoute === route;
        link.classList.toggle("is-active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      },
    );
    document.querySelectorAll(".nav-dropdown").forEach(function (dropdown) {
      dropdown.open = false;
      dropdown.classList.toggle("is-active", route === "booking");
    });
    document.documentElement.dataset.route = route;
    document.getElementById("siteFooter").hidden = false;
    window.scrollTo(0, 0);
  }

  function buildHash(route, params) {
    const query = params instanceof URLSearchParams
      ? params.toString()
      : new URLSearchParams(params || {}).toString();
    return "#/" + route + (query ? "?" + query : "");
  }

  function navigate(route, options) {
    const settings = options || {};
    const page = normalizeRoute(route);
    const hash = buildHash(page, settings.params);
    if (window.location.hash !== hash) {
      if (settings.replace) {
        window.history.replaceState(null, "", hash);
      } else {
        window.history.pushState(null, "", hash);
      }
    }

    showPage(page);
    const params = settings.params instanceof URLSearchParams
      ? settings.params
      : new URLSearchParams(settings.params || "");
    renderLegalDocument(page === "legal" ? params : new URLSearchParams());
    if (page === "booking" && params.has("type")) {
      pendingBusType = params.get("type");
      window.requestAnimationFrame(tryPendingBusType);
    } else {
      pendingBusType = "";
    }
  }

  function renderCurrentRoute() {
    const locationRoute = parseHash(window.location.hash);
    showPage(locationRoute.route);
    renderLegalDocument(
      locationRoute.route === "legal"
        ? locationRoute.params
        : new URLSearchParams(),
    );
    if (locationRoute.route === "booking" && locationRoute.params.has("type")) {
      pendingBusType = locationRoute.params.get("type");
      window.requestAnimationFrame(tryPendingBusType);
    } else {
      pendingBusType = "";
    }
  }

  function moveExistingSupportContent() {
    const helpContent = document.getElementById("helpPageContent");
    const helpDetails = document.getElementById("help");
    const findBookingLink = document.querySelector(
      '#footerSupport a[href="booking.html"]',
    );
    if (helpContent && helpDetails) helpContent.appendChild(helpDetails);
    if (helpContent && findBookingLink) {
      findBookingLink.href = "booking.html";
      helpContent.appendChild(findBookingLink);
    }

    const routeList = document.querySelector(".planned-route-groups");
    const routePageList = document.getElementById("routesPageList");
    if (routeList && routePageList) {
      routePageList.appendChild(routeList.cloneNode(true));
    }

    const policyRoutes = {
      "privacy-policy.html": "privacy",
      "terms-and-conditions.html": "terms",
      "cancellation-policy.html": "cancellation",
    };
    document.querySelectorAll("a[href]").forEach(function (link) {
      const slug = policyRoutes[link.getAttribute("href")];
      if (!slug) return;
      link.href = buildHash("legal", { doc: slug });
      link.dataset.route = "legal";
    });
  }

  document.addEventListener("click", function (event) {
    const busAction = event.target.closest(
      "#busesPageHighlights .available-trip-action",
    );
    if (busAction && !busAction.classList.contains("demo-trip-action")) {
      event.preventDefault();
      const sourceAction = Array.from(
        homeCards.querySelectorAll(".available-trip-action"),
      ).find(function (action) {
        return action.dataset.busId === busAction.dataset.busId;
      });
      if (sourceAction) sourceAction.click();
      return;
    }

    const link = event.target.closest(
      "a[data-route], a[data-page-link], a[href^='#/']",
    );
    if (!link || event.defaultPrevented || link.target === "_blank") return;

    const target = parseHash(link.getAttribute("href"));
    const route = normalizeRoute(
      link.dataset.route || link.dataset.pageLink || target.route,
    );
    if (!Object.prototype.hasOwnProperty.call(routeViews, route)) return;
    event.preventDefault();
    navigate(route, { params: target.params });
  });

  if (busesPrevious) {
    busesPrevious.addEventListener("click", function () {
      busesPageIndex = Math.max(0, busesPageIndex - 1);
      updateBusesPager();
    });
  }
  if (aboutPrevious) {
    aboutPrevious.addEventListener("click", function () {
      aboutPageIndex = Math.max(0, aboutPageIndex - 1);
      updateAboutPage();
    });
  }
  if (aboutNext) {
    aboutNext.addEventListener("click", function () {
      aboutPageIndex = Math.min(1, aboutPageIndex + 1);
      updateAboutPage();
    });
  }
  if (busesNext) {
    busesNext.addEventListener("click", function () {
      busesPageIndex += 1;
      updateBusesPager();
    });
  }
  if (searchResultsPrevious) {
    searchResultsPrevious.addEventListener("click", function () {
      searchResultsPageIndex = Math.max(0, searchResultsPageIndex - 1);
      updateSearchResultsPager();
    });
  }
  if (searchResultsNext) {
    searchResultsNext.addEventListener("click", function () {
      searchResultsPageIndex += 1;
      updateSearchResultsPager();
    });
  }

  if (homeCards && busesCards) {
    syncBusCards();
    busesCardsObserver = new MutationObserver(syncBusCards);
    busesCardsObserver.observe(homeCards, { childList: true });
  }
  if (searchResults) {
    updateSearchResultsPager();
    searchResultsObserver = new MutationObserver(function () {
      searchResultsPageIndex = 0;
      updateSearchResultsPager();
    });
    searchResultsObserver.observe(searchResults, { childList: true });
  }
  moveExistingSupportContent();

  window.WaylineRouter = {
    navigate: navigate,
  };
  window.addEventListener("hashchange", renderCurrentRoute);
  window.addEventListener("popstate", renderCurrentRoute);

  const initialRoute = parseHash(window.location.hash);
  if (!window.location.hash.startsWith("#/")) {
    window.history.replaceState(
      null,
      "",
      buildHash(initialRoute.route, initialRoute.params),
    );
  }
  navigate(initialRoute.route, {
    replace: true,
    params: initialRoute.params,
  });
})();
