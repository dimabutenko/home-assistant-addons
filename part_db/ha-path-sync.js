// Keeps the page opened in the Home Assistant ingress iframe in the browser URL, so that a reload
// (or a bookmark) opens it again. Uses the messages of the HA app panel; does nothing elsewhere.
(function () {
    'use strict';

    var match = window.location.pathname.match(/^\/api\/hassio_ingress\/[^/]+/);
    if (!match || window.parent === window || window.haPathSync) {
        return;
    }
    window.haPathSync = true;

    var ingress = match[0];
    var DONE = 'ha-path-sync'; // window.name survives navigation inside the iframe
    var panel = null;          // URL of the panel in HA, e.g. /896c87a1_part_db
    var reported = null;

    function currentPath() {
        return window.location.pathname.slice(ingress.length) + window.location.search;
    }

    function report() {
        var path = currentPath();
        if (panel === null || path === reported) {
            return;
        }
        reported = path;
        window.parent.postMessage({
            type: 'home-assistant/navigate',
            path: panel + (path === '/' ? '' : path),
            options: { replace: true }
        }, window.location.origin);
    }

    window.addEventListener('message', function (event) {
        var data = event.data;
        if (event.source !== window.parent || event.origin !== window.location.origin ||
            !data || data.type !== 'home-assistant/properties' || !data.route || panel !== null) {
            return;
        }
        panel = data.route.prefix;

        // Only the first page of a freshly created iframe is replaced by the one from the URL.
        if (window.name !== DONE) {
            window.name = DONE;
            var wanted = data.route.path;
            if (wanted && wanted !== '/') {
                // The route has no query string; the parent has the same origin.
                wanted += window.parent.location.search;
                if (wanted !== currentPath()) {
                    panel = null;
                    window.location.replace(ingress + wanted);
                    return;
                }
            }
        }
        report();
        // Turbo changes the URL through the History API, which fires no event.
        window.setInterval(report, 500);
    });

    window.parent.postMessage({ type: 'home-assistant/subscribe-properties' }, window.location.origin);
}());
