/**
 * @file AdminCredentials.mjs
 * @description Admin UI controller for JWT key-pair credentials and signed token management.
 * @license The MIT License (MIT) - [https://github.com/subversivo58/subversivo58.github.io/blob/master/LICENSE]
 * @copyright Copyright (c) 2010-2026 Lauro Moraes - [https://github.com/subversivo58]
 * @version 0.1.0 [development stage]
 */
"use strict";

import { dc } from "../helpers/Exporter.mjs";
import { formatPEM } from "../helpers/Base64.mjs";
import { formatDateTime } from "../helpers/DateFormat.mjs";
import { escHTML } from "../routes/AuthorCache.mjs";
import BootstrapNative from "../vendor/bootstrap-native.mjs";

/**
 * Triggers a JSON file download in the browser.
 * @param {string} filename
 * @param {*} data
 */
const downloadJSONFile = (filename, data) => {
    const json = JSON.stringify(data, null, 4);
    const blob = new Blob([json], {
        type: "application/json;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const link = dc.createElement("a");

    link.href = url;
    link.download = filename;
    link.hidden = true;
    dc.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * Initializes the credentials and JWT issuance UI inside the admin dashboard.
 * @param {Object} options
 * @param {Object} options.settings - Application settings JSON.
 * @param {Object|null} options.jwtManager - Initialized JWTManager instance or null if unavailable.
 * @param {Function} options.getLanguage - Returns active language tag.
 * @return {{ renderCredentials: Function }}
 */
export const initAdminCredentials = ({ settings, jwtManager, getLanguage, translate }) => {
    const credentialsList = dc.getElementById("admin-credentials-list");
    const credentialsCount = dc.getElementById("admin-credentials-count");
    const credentialsEmpty = dc.getElementById("admin-credentials-empty");
    const credentialsExportAllButton = dc.getElementById(
        "admin-credentials-export-all"
    );
    const credentialsImportButton = dc.getElementById(
        "admin-credentials-import"
    );
    const credentialsImportFile = dc.getElementById(
        "admin-credentials-import-file"
    );
    const credentialsNewButton = dc.getElementById("admin-credentials-new");
    const credentialsFeedback = dc.getElementById(
        "admin-credentials-feedback"
    );

    /**
     * Renders the list of JWT credentials and their count.
     * @return {void}
     */
    const renderCredentials = () => {
        if (
            !jwtManager ||
            !credentialsList ||
            !credentialsCount ||
            !credentialsEmpty
        ) {
            return;
        }

        const language = getLanguage();
        const credentials = jwtManager.getCredentials();

        credentialsCount.textContent = String(credentials.length);
        credentialsEmpty.hidden = credentials.length > 0;

        if (credentialsExportAllButton) {
            credentialsExportAllButton.disabled =
                !jwtManager || credentials.length === 0;
        }

        credentialsList.innerHTML = credentials
            .map(credential => {
                const metadata = credential.metadata || {};
                const tokens = Array.isArray(credential.tokens)
                    ? credential.tokens
                    : [];

                const createdAt = metadata.createdAt
                    ? formatDateTime(metadata.createdAt, language, {
                          emptyFallback: "—",
                          invalidFallback: "—"
                      })
                    : "—";

                const credentialName = metadata.name || "Credencial sem nome";
                const credentialDescription =
                    metadata.description || "Sem descrição cadastrada.";

                const tokenHTML = tokens.length
                    ? tokens
                          .map(token => {
                              const expiration = token.expiresAt
                                  ? formatDateTime(
                                        token.expiresAt * 1000,
                                        language,
                                        {
                                            emptyFallback: "—",
                                            invalidFallback: "—"
                                        }
                                    )
                                  : "—";

                              const tokenName = token.name || "JWT sem nome";
                              const tokenDescription =
                                  token.description ||
                                  "Sem descrição cadastrada.";

                              return `
                                <div class="border-top mt-3 pt-3">
                                    <div class="d-flex align-items-start justify-content-between">
                                        <div class="mr-2">
                                            <p class="font-weight-bold mb-1">
                                                ${escHTML(tokenName)}
                                            </p>
                                            <p class="small text-muted mb-2">
                                                ${escHTML(tokenDescription)}
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            class="btn btn-outline-secondary btn-sm rounded-0"
                                            data-jwt-metadata="token"
                                            data-jwt-kid="${escHTML(credential.kid)}"
                                            data-jwt-jti="${escHTML(token.jti || "")}">
                                            Editar
                                        </button>
                                    </div>

                                    <p class="small mb-1">
                                        <strong>Audience:</strong>
                                        ${escHTML(token.aud || "—")}
                                    </p>

                                    <p class="small mb-1">
                                        <strong>JTI:</strong>
                                        <code class="text-break">${escHTML(token.jti || "—")}</code>
                                    </p>

                                    <p class="small mb-2">
                                        <strong>Expiração:</strong>
                                        ${escHTML(expiration)}
                                    </p>

                                    <div class="d-flex flex-wrap">
                                        <button
                                            type="button"
                                            class="btn btn-outline-primary btn-sm rounded-0 mr-2 mb-2"
                                            data-jwt-token-copy="${escHTML(token.jti || "")}"
                                            data-jwt-kid="${escHTML(credential.kid)}">
                                            Copiar JWT
                                        </button>

                                        <button
                                            type="button"
                                            class="btn btn-outline-secondary btn-sm rounded-0 mr-2 mb-2"
                                            data-jwt-token-renew="${escHTML(token.jti || "")}"
                                            data-jwt-kid="${escHTML(credential.kid)}">
                                            Renovar JWT
                                        </button>

                                        <button
                                            type="button"
                                            class="btn btn-outline-danger btn-sm rounded-0 mb-2"
                                            data-jwt-token-delete="${escHTML(token.jti || "")}"
                                            data-jwt-kid="${escHTML(credential.kid)}">
                                            Excluir JWT
                                        </button>
                                    </div>
                                </div>
                            `;
                          })
                          .join("")
                    : `
                        <p class="small text-muted border-top mt-3 pt-3 mb-0">
                            Nenhum JWT gerado para esta credencial.
                        </p>
                    `;

                return `
                    <div class="col-12 col-lg-6 mb-3">
                        <article class="card rounded-0 border h-100">
                            <div class="card-body">
                                <div class="d-flex align-items-start justify-content-between mb-3">
                                    <div class="mr-2">
                                        <h3 class="h5 mb-1">
                                            ${escHTML(credentialName)}
                                        </h3>
                                        <p class="small text-muted mb-0">
                                            ${escHTML(credentialDescription)}
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        class="btn btn-outline-secondary btn-sm rounded-0"
                                        data-jwt-metadata="credential"
                                        data-jwt-kid="${escHTML(credential.kid)}">
                                        Editar
                                    </button>
                                </div>

                                <p class="small text-muted mb-1">
                                    Identificador
                                </p>

                                <p class="text-break">
                                    <code>${escHTML(credential.kid)}</code>
                                </p>

                                <p class="small mb-1">
                                    <strong>Emissor:</strong>
                                    ${escHTML(metadata.issuer || "—")}
                                </p>

                                <p class="small mb-1">
                                    <strong>Algoritmo:</strong>
                                    ${escHTML(metadata.algorithm || "—")}
                                </p>

                                <p class="small mb-3">
                                    <strong>Criação:</strong>
                                    ${escHTML(createdAt)}
                                </p>

                                <div class="d-flex flex-wrap">
                                    <button
                                        type="button"
                                        class="btn btn-info btn-sm rounded-0 mr-2 mb-2"
                                        data-jwt-create="${escHTML(credential.kid)}">
                                        Gerar JWT
                                    </button>

                                    <button
                                        type="button"
                                        class="btn btn-outline-primary btn-sm rounded-0 mr-2 mb-2"
                                        data-jwt-copy="public"
                                        data-jwt-kid="${escHTML(credential.kid)}">
                                        Copiar chave pública
                                    </button>

                                    <button
                                        type="button"
                                        class="btn btn-outline-primary btn-sm rounded-0 mr-2 mb-2"
                                        data-jwt-copy="private"
                                        data-jwt-kid="${escHTML(credential.kid)}">
                                        Copiar chave privada
                                    </button>

                                    <button
                                        type="button"
                                        class="btn btn-outline-secondary btn-sm rounded-0 mr-2 mb-2"
                                        data-jwt-copy="key"
                                        data-jwt-kid="${escHTML(credential.kid)}">
                                        Copiar key (K_)
                                    </button>

                                    <button
                                        type="button"
                                        class="btn btn-outline-secondary btn-sm rounded-0 mr-2 mb-2"
                                        data-jwt-export="${escHTML(credential.kid)}">
                                        Exportar JSON
                                    </button>

                                    <button
                                        type="button"
                                        class="btn btn-outline-danger btn-sm rounded-0 mb-2"
                                        data-jwt-delete="${escHTML(credential.kid)}">
                                        Excluir credencial
                                    </button>
                                </div>

                                <div class="mt-3">
                                    <p class="small font-weight-bold mb-2">
                                        JWTs desta credencial (${tokens.length})
                                    </p>

                                    ${tokenHTML}
                                </div>
                            </div>
                        </article>
                    </div>
                `;
            })
            .join("");
    };

    renderCredentials();

    /**
     * Shows a feedback message in the credentials panel.
     * @param {string} message
     * @param {string} [type="success"] - Bootstrap alert type.
     */
    const showCredentialsFeedback = (message, type = "success") => {
        if (!credentialsFeedback) return;

        credentialsFeedback.className = `alert alert-${type} rounded-0 small mb-3`;
        credentialsFeedback.textContent = message;
        credentialsFeedback.hidden = false;
    };

    const credentialCreateModalElement = dc.getElementById(
        "admin-modal-credential-create"
    );
    const tokenCreateModalElement = dc.getElementById(
        "admin-modal-token-create"
    );
    const metadataModalElement = dc.getElementById("admin-modal-metadata");
    const confirmModalElement = dc.getElementById("admin-modal-confirm");

    const credentialCreateModal = credentialCreateModalElement
        ? new BootstrapNative.Modal(credentialCreateModalElement)
        : null;
    const tokenCreateModal = tokenCreateModalElement
        ? new BootstrapNative.Modal(tokenCreateModalElement)
        : null;
    const metadataModal = metadataModalElement
        ? new BootstrapNative.Modal(metadataModalElement)
        : null;
    const confirmModal = confirmModalElement
        ? new BootstrapNative.Modal(confirmModalElement)
        : null;

    const credentialCreateForm = dc.getElementById(
        "admin-form-credential-create"
    );
    const tokenCreateForm = dc.getElementById("admin-form-token-create");
    const metadataForm = dc.getElementById("admin-form-metadata");
    const tokenAudienceSelect = dc.getElementById("admin-token-audience");
    const confirmSubmitButton = dc.getElementById("admin-confirm-submit");

    /**
     * Fills the audience selector with the services configured in the settings.
     */
    const fillTokenAudiences = () => {
        if (!tokenAudienceSelect) return;
        const services = settings.jwt?.services || [];

        tokenAudienceSelect.innerHTML = "";

        const placeholder = dc.createElement("option");
        placeholder.value = "";
        placeholder.textContent = translate?.("admin_dashboard.credentials.select_service") || "Select a service";
        placeholder.disabled = true;
        placeholder.selected = true;

        tokenAudienceSelect.appendChild(placeholder);

        services.forEach(value => {
            if (typeof value !== "string" || !value.trim()) {
                return;
            }

            const option = dc.createElement("option");
            option.value = value;
            option.textContent = value;

            tokenAudienceSelect.appendChild(option);
        });

        tokenAudienceSelect.disabled = tokenAudienceSelect.options.length <= 1;
    };

    /**
     * Opens the modal to create a credential.
     */
    const openCredentialCreateModal = () => {
        if (!credentialCreateModal || !credentialCreateForm) {
            showCredentialsFeedback(
                "O formulário de criação de credencial não foi encontrado.",
                "danger"
            );
            return;
        }

        credentialCreateForm.reset();
        credentialCreateModal.show();
    };

    /**
     * Opens the modal to create a JWT for a credential.
     * @param {string} kid - Credential identifier.
     */
    const openTokenCreateModal = kid => {
        if (!tokenCreateModal || !tokenCreateForm) {
            showCredentialsFeedback(
                "O formulário de criação de JWT não foi encontrado.",
                "danger"
            );
            return;
        }

        tokenCreateForm.reset();
        dc.getElementById("admin-token-kid").value = kid;
        fillTokenAudiences();

        const expiresSelect = dc.getElementById("admin-token-expires");
        if (expiresSelect) {
            expiresSelect.value = "8h";
        }

        tokenCreateModal.show();
    };

    /**
     * Opens the metadata modal for a credential or token.
     * @param {Object} params
     */
    const openMetadataModal = ({
        type,
        kid,
        jti = "",
        name = "",
        description = ""
    }) => {
        if (!metadataModal || !metadataForm) {
            showCredentialsFeedback(
                "O formulário de edição não foi encontrado.",
                "danger"
            );
            return;
        }

        metadataForm.reset();

        dc.getElementById("admin-metadata-type").value = type;
        dc.getElementById("admin-metadata-kid").value = kid;
        dc.getElementById("admin-metadata-jti").value = jti;
        dc.getElementById("admin-metadata-name").value = name;
        dc.getElementById("admin-metadata-description").value = description;

        const title = dc.getElementById("admin-modal-metadata-title");
        if (title) {
            title.textContent =
                type === "credential"
                    ? "Editar credencial"
                    : "Editar identificação do JWT";
        }

        metadataModal.show();
    };

    let pendingCredentialOperation = null;

    /**
     * Opens the confirmation modal for a deletion or renewal.
     * @param {Object} options
     * @param {string} options.type - Kind of item to delete or renew.
     * @param {string} options.kid - Credential identifier.
     * @param {string} [options.jti=""] - Token identifier, when applicable.
     * @param {string} options.message - Message shown to the user.
     */
    const openConfirmModal = ({ type, kid, jti = "", message }) => {
        if (!confirmModal) {
            showCredentialsFeedback(
                "O modal de confirmação não foi encontrado.",
                "danger"
            );
            return;
        }

        pendingCredentialOperation = {
            type,
            kid,
            jti
        };

        dc.getElementById("admin-confirm-type").value = type;
        dc.getElementById("admin-confirm-kid").value = kid;
        dc.getElementById("admin-confirm-jti").value = jti;

        const messageElement = dc.getElementById("admin-modal-confirm-message");
        if (messageElement) {
            messageElement.textContent = message;
        }

        const title = dc.getElementById("admin-modal-confirm-title");
        if (title) {
            title.textContent =
                type === "renew"
                    ? "Confirmar renovação"
                    : "Confirmar exclusão";
        }

        if (confirmSubmitButton) {
            confirmSubmitButton.textContent =
                type === "renew" ? "Renovar JWT" : "Excluir";
            confirmSubmitButton.classList.toggle(
                "btn-danger",
                type !== "renew"
            );
            confirmSubmitButton.classList.toggle(
                "btn-info",
                type === "renew"
            );
        }

        confirmModal.show();
    };

    /**
     * Returns a credential by its identifier.
     * @param {string} kid
     * @return {Object|undefined}
     */
    const getCredentialByKid = kid =>
        jwtManager?.getCredentials().find(item => item.kid === kid);

    if (credentialsNewButton) {
        credentialsNewButton.disabled = !jwtManager;

        credentialsNewButton.addEventListener("click", () => {
            if (!jwtManager) return;
            openCredentialCreateModal();
        });
    }

    if (credentialsExportAllButton) {
        credentialsExportAllButton.disabled =
            !jwtManager || jwtManager.getCredentials().length === 0;

        credentialsExportAllButton.addEventListener("click", () => {
            if (!jwtManager) return;

            try {
                const payload = jwtManager.exportCredentials();

                if (!payload.credentials.length) {
                    showCredentialsFeedback(
                        "Nenhuma credencial cadastrada para exportar.",
                        "warning"
                    );
                    return;
                }

                const dateStamp = new Date().toISOString().slice(0, 10);

                downloadJSONFile(
                    `subversivo58-credenciais-${dateStamp}.json`,
                    payload
                );

                showCredentialsFeedback(
                    `Exportação concluída: ${payload.credentials.length} credencial(is) salva(s) em JSON.`
                );
            } catch (error) {
                console.error(
                    "[JWT]: Não foi possível exportar as credenciais.",
                    error
                );

                showCredentialsFeedback(
                    error?.message ||
                        "Não foi possível exportar as credenciais.",
                    "danger"
                );
            }
        });
    }

    if (credentialsImportButton && credentialsImportFile) {
        credentialsImportButton.disabled = !jwtManager;

        credentialsImportButton.addEventListener("click", () => {
            if (!jwtManager) return;
            credentialsImportFile.value = "";
            credentialsImportFile.click();
        });

        credentialsImportFile.addEventListener("change", async () => {
            const file = credentialsImportFile.files?.[0];
            credentialsImportFile.value = "";

            if (!file || !jwtManager) return;

            credentialsImportButton.disabled = true;

            try {
                const content = await file.text();
                const summary = await jwtManager.importCredentials(content);

                renderCredentials();

                const details =
                    summary.overwritten > 0
                        ? ` (${summary.overwritten} sobrescrita(s))`
                        : "";

                showCredentialsFeedback(
                    `Importação concluída: ${summary.imported} credencial(is) importada(s)${details}.`
                );
            } catch (error) {
                console.error(
                    "[JWT]: Não foi possível importar as credenciais.",
                    error
                );

                showCredentialsFeedback(
                    error?.message ||
                        "Não foi possível importar o arquivo de credenciais.",
                    "danger"
                );
            } finally {
                credentialsImportButton.disabled = false;
            }
        });
    }

    if (credentialCreateForm) {
        credentialCreateForm.addEventListener("submit", async event => {
            event.preventDefault();

            if (!jwtManager) return;

            const submitButton = dc.getElementById(
                "admin-credential-create-submit"
            );
            const name = dc
                .getElementById("admin-credential-name")
                .value.trim();
            const description = dc
                .getElementById("admin-credential-description")
                .value.trim();

            if (!name || !description) {
                showCredentialsFeedback(
                    "Informe o nome e a descrição da credencial.",
                    "danger"
                );
                return;
            }

            if (submitButton) submitButton.disabled = true;

            try {
                await jwtManager.createCredential({ name, description });
                credentialCreateModal?.hide();
                renderCredentials();
                showCredentialsFeedback("Credencial criada com sucesso.");
            } catch (error) {
                console.error(
                    "[JWT]: Não foi possível criar a credencial.",
                    error
                );
                showCredentialsFeedback(
                    error?.message || String(error),
                    "danger"
                );
            } finally {
                if (submitButton) submitButton.disabled = false;
            }
        });
    }

    if (tokenCreateForm) {
        tokenCreateForm.addEventListener("submit", async event => {
            event.preventDefault();

            if (!jwtManager) return;

            const submitButton = dc.getElementById("admin-token-create-submit");
            const kid = dc.getElementById("admin-token-kid").value;
            const name = dc.getElementById("admin-token-name").value.trim();
            const description = dc
                .getElementById("admin-token-description")
                .value.trim();
            const aud = tokenAudienceSelect?.value || "";
            const expiresIn = dc.getElementById("admin-token-expires").value;
            const services = settings.jwt?.services || [];

            if (!name || !description || !aud) {
                showCredentialsFeedback(
                    "Preencha todos os campos para gerar o JWT.",
                    "danger"
                );
                return;
            }

            if (!services.includes(aud)) {
                showCredentialsFeedback(
                    "O serviço selecionado não está configurado.",
                    "danger"
                );
                return;
            }

            if (!["8h", "6m", "1y"].includes(expiresIn)) {
                showCredentialsFeedback(
                    "A validade selecionada é inválida.",
                    "danger"
                );
                return;
            }

            if (submitButton) submitButton.disabled = true;

            try {
                await jwtManager.createToken({
                    kid,
                    name,
                    description,
                    aud,
                    expiresIn
                });
                tokenCreateModal?.hide();
                renderCredentials();
                showCredentialsFeedback("JWT criado com sucesso.");
            } catch (error) {
                console.error("[JWT]: Could not generate the JWT.", error);
                showCredentialsFeedback(
                    error?.message || String(error),
                    "danger"
                );
            } finally {
                if (submitButton) submitButton.disabled = false;
            }
        });
    }

    if (metadataForm) {
        metadataForm.addEventListener("submit", async event => {
            event.preventDefault();

            if (!jwtManager) return;

            const submitButton = dc.getElementById("admin-metadata-submit");
            const type = dc.getElementById("admin-metadata-type").value;
            const kid = dc.getElementById("admin-metadata-kid").value;
            const jti = dc.getElementById("admin-metadata-jti").value;
            const name = dc.getElementById("admin-metadata-name").value.trim();
            const description = dc
                .getElementById("admin-metadata-description")
                .value.trim();

            if (!name || !description) {
                showCredentialsFeedback(
                    "Informe o nome e a descrição.",
                    "danger"
                );
                return;
            }

            if (submitButton) submitButton.disabled = true;

            try {
                if (type === "credential") {
                    await jwtManager.updateCredentialMetadata({
                        kid,
                        name,
                        description
                    });
                } else if (type === "token") {
                    await jwtManager.updateTokenMetadata({
                        kid,
                        jti,
                        name,
                        description
                    });
                } else {
                    throw new Error("Invalid metadata type.");
                }

                metadataModal?.hide();
                renderCredentials();
                showCredentialsFeedback(
                    "Identificação atualizada com sucesso."
                );
            } catch (error) {
                console.error(
                    "[JWT]: Não foi possível atualizar os metadados.",
                    error
                );
                showCredentialsFeedback(
                    error?.message || String(error),
                    "danger"
                );
            } finally {
                if (submitButton) submitButton.disabled = false;
            }
        });
    }

    if (confirmSubmitButton) {
        confirmSubmitButton.addEventListener("click", async () => {
            if (!jwtManager || !pendingCredentialOperation) {
                return;
            }

            const operation = pendingCredentialOperation;
            confirmSubmitButton.disabled = true;

            try {
                switch (operation.type) {
                    case "token-delete":
                        await jwtManager.deleteToken({
                            kid: operation.kid,
                            jti: operation.jti
                        });
                        showCredentialsFeedback("JWT excluído com sucesso.");
                        break;

                    case "credential-delete":
                        await jwtManager.deleteCredential(operation.kid);
                        showCredentialsFeedback(
                            "Credencial e todos os seus JWTs foram excluídos."
                        );
                        break;

                    case "renew":
                        await jwtManager.refresh({
                            kid: operation.kid,
                            jti: operation.jti
                        });
                        showCredentialsFeedback("JWT renovado com sucesso.");
                        break;

                    default:
                        throw new Error(
                            "Operação de credencial desconhecida."
                        );
                }

                confirmModal?.hide();
                pendingCredentialOperation = null;
                renderCredentials();
            } catch (error) {
                console.error(
                    "[JWT]: Não foi possível concluir a operação.",
                    error
                );
                showCredentialsFeedback(
                    error?.message || String(error),
                    "danger"
                );
            } finally {
                confirmSubmitButton.disabled = false;
            }
        });
    }

    if (credentialsList) {
        credentialsList.addEventListener("click", async event => {
            const button = event.target.closest(
                [
                    "[data-jwt-copy]",
                    "[data-jwt-export]",
                    "[data-jwt-delete]",
                    "[data-jwt-create]",
                    "[data-jwt-token-copy]",
                    "[data-jwt-token-renew]",
                    "[data-jwt-token-delete]",
                    "[data-jwt-metadata]"
                ].join(", ")
            );

            if (!button || !jwtManager) return;

            const kid =
                button.dataset.jwtKid ||
                button.dataset.jwtExport ||
                button.dataset.jwtDelete ||
                button.dataset.jwtCreate;

            const credential = getCredentialByKid(kid);

            if (!credential) {
                showCredentialsFeedback(
                    "Credencial não encontrada.",
                    "danger"
                );
                return;
            }

            if (button.dataset.jwtCreate) {
                openTokenCreateModal(kid);
                return;
            }

            if (button.dataset.jwtMetadata) {
                const type = button.dataset.jwtMetadata;

                if (type === "credential") {
                    openMetadataModal({
                        type,
                        kid,
                        name: credential.metadata?.name || "",
                        description: credential.metadata?.description || ""
                    });
                    return;
                }

                if (type === "token") {
                    const jti = button.dataset.jwtJti;
                    const tokenRecord = credential.tokens.find(
                        item => item.jti === jti
                    );

                    if (!tokenRecord) {
                        showCredentialsFeedback(
                            "JWT não encontrado.",
                            "danger"
                        );
                        return;
                    }

                    openMetadataModal({
                        type,
                        kid,
                        jti,
                        name: tokenRecord.name || "",
                        description: tokenRecord.description || ""
                    });
                    return;
                }
            }

            if (button.dataset.jwtTokenDelete) {
                const jti = button.dataset.jwtTokenDelete;
                openConfirmModal({
                    type: "token-delete",
                    kid,
                    jti,
                    message:
                        "Deseja realmente excluir somente este JWT? A credencial e os demais tokens serão mantidos."
                });
                return;
            }

            if (button.dataset.jwtTokenRenew) {
                const jti = button.dataset.jwtTokenRenew;
                openConfirmModal({
                    type: "renew",
                    kid,
                    jti,
                    message:
                        "Deseja renovar este JWT? O token será substituído por uma nova emissão."
                });
                return;
            }

            if (button.dataset.jwtTokenCopy) {
                const jti = button.dataset.jwtTokenCopy;
                const tokenRecord = credential.tokens.find(
                    item => item.jti === jti
                );

                if (!tokenRecord?.token) {
                    showCredentialsFeedback("JWT não encontrado.", "danger");
                    return;
                }

                try {
                    await navigator.clipboard.writeText(tokenRecord.token);
                    showCredentialsFeedback(
                        "JWT copiado para a área de transferência."
                    );
                } catch (error) {
                    console.error(
                        "[JWT]: Não foi possível copiar o JWT.",
                        error
                    );
                    showCredentialsFeedback(
                        error?.message || "Não foi possível copiar o JWT.",
                        "danger"
                    );
                }
                return;
            }

            if (button.dataset.jwtCopy) {
                const type = button.dataset.jwtCopy;
                let value;

                try {
                    switch (type) {
                        case "public":
                            value = formatPEM(
                                credential.keyPair.publicKey.value,
                                "public"
                            );
                            break;

                        case "private":
                            value = formatPEM(
                                credential.keyPair.privateKey.value,
                                "private"
                            );
                            break;

                        case "key":
                            value = `K_${kid}`;
                            break;

                        default:
                            throw new Error("Invalid copy type.");
                    }

                    await navigator.clipboard.writeText(value);
                    showCredentialsFeedback(
                        "Conteúdo copiado para a área de transferência."
                    );
                } catch (error) {
                    console.error(
                        "[JWT]: Não foi possível copiar o conteúdo.",
                        error
                    );
                    showCredentialsFeedback(
                        error?.message ||
                            "Não foi possível copiar para a área de transferência.",
                        "danger"
                    );
                }
                return;
            }

            if (button.dataset.jwtExport) {
                try {
                    const exported = jwtManager.exportCredential(kid);
                    downloadJSONFile(
                        `subversivo58-credencial-K_${kid}.json`,
                        exported
                    );
                    showCredentialsFeedback("Credencial exportada em JSON.");
                } catch (error) {
                    console.error(
                        "[JWT]: Não foi possível exportar a credencial.",
                        error
                    );
                    showCredentialsFeedback(
                        error?.message ||
                            "Não foi possível exportar a credencial.",
                        "danger"
                    );
                }
                return;
            }

            if (button.dataset.jwtDelete) {
                openConfirmModal({
                    type: "credential-delete",
                    kid,
                    message:
                        "Deseja excluir esta credencial? O par de chaves e todos os JWTs associados serão removidos do armazenamento local."
                });
            }
        });
    }

    return { renderCredentials };
};
