<!-- DRAWER -->
<div data-drawer="drawer-menu" class="drawer-menu drawer-container drawer-md fx md-z-index invisible">
    <div class="arrow-up pa"></div>
    <div class="arrow-up-s pr"></div>
    <div class="drawer-box p-2">
        <div class="drawer-content-scroll">
        <div id="drawer-icons" class="row p-3">
            <!-- LANGUAGE -->
            <div id="drawer-language-selector" data-toggle="modal" data-target="#modal-language-selector" class="p-2 col-4 ct cp">
                <span class="d-block p-1">💬</span>
                <span data-i18n-html="drawer.words.lang" class="i18n d-block"></span>
            </div>
            <!-- SETTINGS -->
            <div class="p-2 col-4 blue ct cp">
                <a id="slide-link" href="#settings-slide" class="tdu-none">
                    <span class="d-block p-1">⚙️</span>
                    <span data-i18n-html="words.settings" class="i18n d-block tc"></span>
                </a>
            </div>
            <!-- NOTIFICATIONS -->
            <div id="drawer-notifications" data-toggle="modal" data-target="#modal-notification" class="p-2 col-4 ct cp d-none">
                <span class="d-block p-1">🔔</span>
                <span data-i18n-html="drawer.words.not" class="i18n d-block"></span>
            </div>
            <!-- GEOLOCATION -->
            <div data-toggle="modal" data-target="#modal-geolocation" id="drawer-geolocation" class="p-2 col-4 ct cp d-none">
                <span class="d-block p-1">🧭</span>
                <span data-i18n-html="drawer.words.geo" class="i18n d-block"></span>
            </div>
            <!-- MEDIA VIDEO -->
            <div data-toggle="modal" data-target="#modal-getmedia-video" id="drawer-video" class="p-2 col-4 ct cp d-none">
                <span class="d-block p-1">📷</span>
                <span data-i18n-html="drawer.words.cam" class="i18n d-block"></span>
            </div>
            <!-- MEDIA AUDIO -->
            <div data-toggle="modal" data-target="#modal-getmedia-audio" id="drawer-audio" class="p-2 col-4 ct cp d-none">
                <span class="d-block p-1">🎤</span>
                <span data-i18n-html="drawer.words.mic" class="i18n d-block"></span>
            </div>
            <!-- NOTES -->
            <div data-toggle="modal" data-target="#modal-fast-notes" class="p-2 col-4 ct cp">
                <span class="d-block p-1">📝</span>
                <span data-i18n-html="drawer.words.note" class="i18n d-block"></span>
            </div>
            <!-- SHARE -->
            <div id="drawer-share" class="p-2 col-4 ct cp">
                <span class="d-block p-1">🔗</span>
                <span data-i18n-html="drawer.words.share" class="i18n d-block"></span>
            </div>
            <div id="drawer-offline" data-toggle="modal" data-target="#modal-offline-resources" class="d-none p-2 col-4 green-special ct cp">
                <span class="d-block p-1">📶</span>
                <span data-i18n-html="drawer.words.offline" class="i18n d-block"></span>
            </div>
            <div id="drawer-install-app" class="d-none p-2 col-4 green-special ct cp">
                <span class="d-block p-1">📲</span>
                <span data-i18n-html="drawer.words.install_app" class="i18n d-block"></span>
            </div>
            <!-- COLOR UI-->
            <div class="p-2 col-4 ct cp">
                <a id="slide-link" href="#color-palette-slide" class="tdu-none">
                    <span class="d-block p-1">🎨</span>
                    <span data-i18n-html="drawer.words.color" class="i18n d-block"></span>
                </a>
            </div>
            <!-- LABORATORY -->
            <div class="p-2 col-4 ct cp">
                <a href="/lab/" class="tdu-none">
                    <span class="d-block p-1">🧪</span>
                    <span data-i18n-html="drawer.words.lab" class="i18n d-block"></span>
                </a>
            </div>

            <!-- FEEDBACK -->
            <div data-toggle="modal" data-target="#modal-feedback" class="p-2 col-4 ct cp">
                <span class="d-block p-1 fa fa-rocket fa-2x">📢</span>
                <span data-i18n-html="drawer.words.feedback" class="i18n d-block"></span>
            </div>
            <!-- CLEAR META-DATA -->
            <div data-toggle="modal" data-target="#modal-clear-metadata" class="p-2 col-4 ct cp">
                <span class="d-block p-1">♻️</span>
                <span data-i18n-html="drawer.words.clear" class="i18n d-block"></span>
            </div>
            <!-- BUGS REPPORT -->
            <div data-toggle="modal" data-target="#modal-bugs-report" class="p-2 col-4 ct cp">
                <span class="d-block p-1 fa fa-bug fa-2x">🐛</span>
                <span data-i18n-html="drawer.words.bug" class="i18n d-block"></span>
            </div>

            <div data-toggle="modal" data-target="#modal-source-version-info" class="p-2 col-4 ct cp">
                <span class="d-block p-1">📦</span>
                <span class="d-block i18n" data-i18n-html="drawer.version"></span>
            </div>

            <!-- THEME -->
            <div id="drawer-theme" class="p-2 col-4 ct cp">
                <button type="button" id="drawer-theme-dark" class="w-100 p-0 border-0 bg-transparent text-reset cp">
                    <span class="d-block p-1">⚫</span>
                    <span data-i18n-html="drawer.words.theme_dark" class="i18n d-block"></span>
                </button>
                <button type="button" id="drawer-theme-light" class="w-100 p-0 border-0 bg-transparent text-reset cp d-none">
                    <span class="d-block p-1">⚪</span>
                    <span data-i18n-html="drawer.words.theme_light" class="i18n d-block"></span>
                </button>
            </div>

            <!-- ADMINISTRATION -->
            <div id="drawer-admin" class="p-2 col-4 ct cp d-none">
                <a href="/admin.html" class="tdu-none">
                    <span class="d-block p-1">🛡️</span>
                    <span class="d-block tc i18n" data-i18n-html="drawer.words.admin"></span>
                </a>
            </div>

        </div>

        <!-- AUTHCHAIN EXTERNAL PLUGINS -->
        <div id="drawer-plugin-section" class="authchain-plugin-section d-none">
            <div class="authchain-plugin-divider border-top pt-2">
                <div class="authchain-plugin-heading small font-weight-bold text-muted text-left px-3"></div>
            </div>
            <div id="drawer-plugin-icons" class="row mx-0 px-3"></div>
            <div class="authchain-plugin-footer border-top mt-2 pt-2 px-3">
                <button
                    type="button"
                    id="drawer-clear-plugin-storage"
                    class="btn btn-link btn-sm px-0"
                >Clear plugin storage</button>
            </div>
        </div>

        </div>

        <!-- AUTHCHAIN PLUGIN IMPORT -->
        <div id="drawer-more-itens" class="row mx-0 bg-light-gray">
            <button
                type="button"
                id="drawer-add-plugins"
                class="btn btn-link btn-sm col-12 text-center"
            >
                <span
                    class="i18n"
                    data-i18n-html="drawer.words.add_plugins"
                ></span>
            </button>
        </div>
    </div>
</div>
