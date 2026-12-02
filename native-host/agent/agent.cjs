#!/usr/bin/env node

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

// Listen for incoming messages from the browser extension on stdin.
// Each message follows Chrome's native messaging wire format:
// first 4 bytes = payload length (little-endian uint32), then the JSON payload.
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
        const certMsg = await tlsConnection(parsedMessage.domain);

        // Encode the response back to the extension using the same wire format.
        const jsonMsg = JSON.stringify(certMsg, null, 2);
        const bufLength = Buffer.byteLength(jsonMsg);
        const fullMessage = Buffer.alloc(4 + bufLength);

        fullMessage.writeUInt32LE(bufLength, 0);
        fullMessage.write(jsonMsg, 4);

        process.stdout.write(fullMessage);
    }
});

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

        const socket = tls.connect(options, function() {
            const certificate = socket.getPeerCertificate();

            if (!certificate) {
                resolve({"Empty": "The certificate was empty"});
            } else {
                // Extract additional signature metadata using Node's X509Certificate API.
                const x509Cert = new X509Certificate(certificate.raw);
                const data = {
                    cert: certificate,
                    signatureAlgorithm: x509Cert.signatureAlgorithm,
                    signatureAlgorithmOid: x509Cert.signatureAlgorithmOid,
                };
                resolve(data);
            }

            socket.end();
        });
    });
}