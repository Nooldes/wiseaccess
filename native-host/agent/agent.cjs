
/**
 * @file agent.cjs
 * @description Chrome Native Messaging host for TLS certificate extraction.
 *
 * This script is invoked by the browser extension via Chrome's Native Messaging
 * protocol. It reads a domain name from stdin, opens a TLS connection to that
 * domain, extracts the peer certificate, and writes the certificate data back
 * to stdout using the native messaging length-prefixed wire format.
 *
 * Wire format (both directions):
 *   [4-byte LE uint32 length][JSON payload of that length]
 *
 * Registration:
 *   This script must be registered on the host OS via the companion manifest
 *   file (com.company.tls_agent.json). See docs/deployment.md for details.
 */

const tls = require('tls');
const crypto = require('crypto');
const X509Certificate = crypto.X509Certificate;
const os = require('os');
const fs = require('node:fs');
const path = require('node:path');


// Listen for incoming messages from the browser extension on stdin.
// Each message follows Chrome's native messaging wire format:
// first 4 bytes = payload length (little-endian uint32), then the JSON payload.
readUserConfig();

function readUserConfig() {
    try {
        const raw = fs.readFileSync(path.join(__dirname, 'user_config.json'), 'utf8'); // File should be in same place as agent
        const data = JSON.parse(raw);
        const displayName = data.displayName ?? ""
        allData = {
            ...data,
            hostname: displayName.trim() || os.hostname().split('.')[0]
        }
        sendMessage({
            userConfig: allData
        });
    } catch (error) {
        sendMessage({
            error: error.message
        });
    }

}

async function writeUserConfig(data) {
    try {
        await fs.promises.writeFile(path.join(__dirname, "user_config.json"), JSON.stringify(data, null, 2));

    } catch (error) {
        sendMessage({
            error: error.message
        });
    }

}

process.stdin.on('readable', async function () {
    let chunk;
    while ((chunk = process.stdin.read(4)) !== null) {
        // Read the 4-byte length prefix to know how many bytes of JSON follow.
        const length = chunk.readUInt32LE(0);
        const message = process.stdin.read(length);
        if (!message) {
            return;
        }
        // The extension sends { domain: "example.com" } as the message payload.
        const parsedMessage = JSON.parse(message.toString());

        // Open a TLS connection and extract the certificate.
        if ("domain" in parsedMessage) {


            const certMsg = await tlsConnection(parsedMessage.domain);
            sendMessage(certMsg);
            // Encode the response back to the extension using the same wire format.
        } else if ("user_config" in parsedMessage) {
            await writeUserConfig(parsedMessage.user_config);





        }
    }
});

function sendMessage(message) {
    const jsonMsg = JSON.stringify(message, null, 2);
    const bufLength = Buffer.byteLength(jsonMsg);
    const fullMessage = Buffer.alloc(4 + bufLength);

    fullMessage.writeUInt32LE(bufLength, 0);
    fullMessage.write(jsonMsg, 4);

    process.stdout.write(fullMessage);

}
/**
 * Opens a TLS connection to the given domain and extracts certificate details.
 *
 * @param {string} domain - The hostname to connect to on port 443.
 * @returns {Promise<Object>} Certificate data including the raw cert object,
 *   signature algorithm name, and signature algorithm OID.
 */
function tlsConnection(domain) {
    return new Promise(function(resolve, reject) {
        const options = {
            host: domain,
            port: 443,
            // Accept certificates that would normally be rejected (e.g. private CAs,
            // self-signed certs used behind VPNs). The extension handles policy
            // evaluation separately - this agent only extracts raw cert data.
            rejectUnauthorized: false,
            servername: domain,
        };
        let unauthorisedValue = null;
        const socket = tls.connect(options, function() {
            const certificate = socket.getPeerCertificate();
            if (socket.authorized === false) {
                unauthorisedValue = socket.authorizationError;

            }
            if (!certificate) {
                resolve({"Empty": "The certificate was empty"});
            } else {
                // Extract additional signature metadata using Node's X509Certificate API.
                const x509Cert = new X509Certificate(certificate.raw);
                // getCipher() returns null if the handshake hasn't completed; null-safe.
                const cipher = socket.getCipher() ?? null;
                const data = {
                    certificateData: {
                        cert: certificate,
                        signatureAlgorithm: x509Cert.signatureAlgorithm,
                        unauthorisedValue: unauthorisedValue,
                        originalDomain: domain,
                        tlsVersion: socket.getProtocol(),
                        cipherSuite: cipher?.standardName ?? cipher?.name ?? null
                    }
                };
                resolve(data);
            }

            socket.end();
        });
    });
}