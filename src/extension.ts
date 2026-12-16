
import * as vscode from 'vscode';

let preview: vscode.WebviewPanel | undefined;
let previewDocument: vscode.TextDocument | undefined;
let saveListener: vscode.Disposable | undefined;

function getBaseUri(
    document: vscode.TextDocument
): vscode.Uri {
    return vscode.Uri.joinPath(document.uri, '..');
}

async function renderPreview(
    panel: vscode.WebviewPanel,
    document: vscode.TextDocument
) {
    const folder = vscode.workspace.getWorkspaceFolder(
        document.uri
    );

    if (!folder) {
        vscode.window.showErrorMessage(
            'Open an HTML file inside a workspace first.'
        );
        return;
    }

    const html = document.getText();
    const base = panel.webview.asWebviewUri(
        getBaseUri(document)
    ).toString() + '/';

    const nonce = Array.from(
        { length: 32 },
        () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
            .charAt(Math.floor(Math.random() * 62))
    ).join('');

    const csp = [
        "default-src 'none'",
        `img-src ${panel.webview.cspSource} https: data: blob:`,
        `style-src ${panel.webview.cspSource} 'unsafe-inline' https:`,
        `script-src ${panel.webview.cspSource} 'unsafe-inline' https:`,
        `connect-src ${panel.webview.cspSource} https: http: wss: ws:`,
        `font-src ${panel.webview.cspSource} https: data:`,
        `frame-src https: http:`
    ].join('; ');

    let output = html;

    const baseTag = `<base href="${base}">`;

    if (/<head(?:\s[^>]*)?>/i.test(output)) {
        output = output.replace(
            /<head(?:\s[^>]*)?>/i,
            match => match + baseTag
        );
    } else {
        output = baseTag + output;
    }

    const cspTag =
        `<meta http-equiv="Content-Security-Policy" content="${csp}">`;

    output = output.replace(
        /<head(?:\s[^>]*)?>/i,
        match => match + cspTag
    );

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

    previewDocument = editor.document;

    if (preview) {
        preview.reveal(
            beside
                ? vscode.ViewColumn.Beside
                : vscode.ViewColumn.Active
        );
    } else {
        preview = vscode.window.createWebviewPanel(
            'webrunner.preview',
            `Preview: ${editor.document.fileName.split('/').pop()}`,
            beside
                ? vscode.ViewColumn.Beside
                : vscode.ViewColumn.Active,
            {
                enableScripts: true,
                localResourceRoots: [
                    vscode.workspace.getWorkspaceFolder(
                        editor.document.uri
                    )!.uri
                ]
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
        document => {
            if (
                preview &&
                previewDocument &&
                document.uri.toString() ===
                    previewDocument.uri.toString()
            ) {
                renderPreview(preview, document);
            }
        }
    );

    context.subscriptions.push(saveListener);

    renderPreview(preview, editor.document);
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
                    await renderPreview(
                        preview,
                        previewDocument
                    );
                }
            }
        )
    );
}

export function deactivate() {
    saveListener?.dispose();
    preview?.dispose();
}
