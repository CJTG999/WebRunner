import * as vscode from 'vscode';

let preview: vscode.WebviewPanel | undefined;
let previewDocument: vscode.TextDocument | undefined;
let saveListener: vscode.Disposable | undefined;

function getBaseUri(document: vscode.TextDocument): vscode.Uri {
    return vscode.Uri.joinPath(document.uri, '..');
}

function getWebviewDirectoryUri(
    webview: vscode.Webview,
    directory: vscode.Uri
): string {
    // Add the trailing slash to the URI path BEFORE converting it.
    // asWebviewUri() may produce a URL containing a query string in web
    // editors, so appending "/" to the converted string breaks the URL.
    const directoryWithSlash = directory.with({
        path: directory.path.endsWith('/')
            ? directory.path
            : directory.path + '/'
    });

    return webview.asWebviewUri(directoryWithSlash).toString();
}

async function renderPreview(
    panel: vscode.WebviewPanel,
    document: vscode.TextDocument
) {
    const html = document.getText();
    const base = getWebviewDirectoryUri(
        panel.webview,
        getBaseUri(document)
    );

    const csp = [
        "default-src 'none'",
        `img-src ${panel.webview.cspSource} https: data: blob:`,
        `style-src ${panel.webview.cspSource} 'unsafe-inline' https:`,
        `script-src ${panel.webview.cspSource} 'unsafe-inline' https:`,
        `connect-src ${panel.webview.cspSource} https: http: wss: ws:`,
        `font-src ${panel.webview.cspSource} https: data:`,
        'frame-src https: http:'
    ].join('; ');

    // Respect a base URL explicitly supplied by the page. Inserting our
    // own <base> before it would override CDN URLs (browsers use the first
    // base element), breaking otherwise-valid relative asset paths.
    const hasBaseTag = /<base\b[^>]*>/i.test(html);
    const baseTag = hasBaseTag ? '' : `<base href="${base}">`;
    const cspTag =
        `<meta http-equiv="Content-Security-Policy" content="${csp}">`;

    let output = html;

    if (/<head(?:\s[^>]*)?>/i.test(output)) {
        output = output.replace(
            /<head(?:\s[^>]*)?>/i,
            match => match + cspTag + baseTag
        );
    } else {
        output = cspTag + baseTag + output;
    }

    panel.webview.html = output;
}

function openPreview(
    context: vscode.ExtensionContext,
    beside: boolean
) {
    const editor = vscode.window.activeTextEditor;

    if (!editor || editor.document.languageId !== 'html') {
        vscode.window.showWarningMessage(
            'Open an HTML file before starting WebRunner.'
        );
        return;
    }

    const document = editor.document;
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(
        document.uri
    );

    // A single HTML file opened without a workspace is supported too.
    // In that case, restrict the webview to the file's containing folder.
    const resourceRoot = workspaceFolder?.uri ?? getBaseUri(document);
    const fileName = document.uri.path.split('/').pop() || 'index.html';

    previewDocument = document;

    if (preview) {
        preview.reveal(
            beside
                ? vscode.ViewColumn.Beside
                : vscode.ViewColumn.Active
        );
    } else {
        preview = vscode.window.createWebviewPanel(
            'webrunner.preview',
            `Preview: ${fileName}`,
            beside
                ? vscode.ViewColumn.Beside
                : vscode.ViewColumn.Active,
            {
                enableScripts: true,
                localResourceRoots: [resourceRoot]
            }
        );

        preview.onDidDispose(() => {
            preview = undefined;
            previewDocument = undefined;
            saveListener?.dispose();
            saveListener = undefined;
        }, null, context.subscriptions);
    }

    saveListener?.dispose();

    saveListener = vscode.workspace.onDidSaveTextDocument(
        savedDocument => {
            if (
                preview &&
                previewDocument &&
                savedDocument.uri.toString() ===
                    previewDocument.uri.toString()
            ) {
                void renderPreview(preview, savedDocument);
            }
        }
    );

    context.subscriptions.push(saveListener);
    void renderPreview(preview, document);
}

export function activate(context: vscode.ExtensionContext) {
    context.subscriptions.push(
        vscode.commands.registerCommand(
            'webrunner.openPreview',
            () => openPreview(context, false)
        ),

        vscode.commands.registerCommand(
            'webrunner.openPreviewBeside',
            () => openPreview(context, true)
        ),

        vscode.commands.registerCommand(
            'webrunner.refreshPreview',
            async () => {
                if (preview && previewDocument) {
                    await renderPreview(preview, previewDocument);
                }
            }
        )
    );
}

export function deactivate() {
    saveListener?.dispose();
    preview?.dispose();
}
