// Next injects a Buffer shim without base64url support. Use the library's own
// browser path for Telegram login tokens and document IDs.
module.exports = (source) => "const Buffer = undefined;\n" + source;
