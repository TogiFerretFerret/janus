// --- Cryptographic Core for Project Janus ---
// Uses the browser's built-in Web Crypto API (SubtleCrypto) for all operations.

const PBKDF2_ITERATIONS = 250000; // Number of iterations for key derivation
const SALT_LENGTH = 16; // 16 bytes = 128 bits
const IV_LENGTH = 12; // 12 bytes = 96 bits, optimal for AES-GCM

// --- Helper Functions ---

const bufferToBase64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));
const base64ToBuffer = (base64) => Uint8Array.from(atob(base64), c => c.charCodeAt(0)).buffer;

// --- Key Management ---

/**
 * Derives a 256-bit AES-GCM key from a password and salt using PBKDF2.
 * @param {string} password - The user's password.
 * @param {ArrayBuffer} salt - The salt to use for derivation.
 * @returns {Promise<CryptoKey>} The derived CryptoKey object.
 */
const deriveKey = async (password, salt) => {
    const keyMaterial = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );
    return crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt: salt,
            iterations: PBKDF2_ITERATIONS,
            hash: 'SHA-256'
        },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
    );
};

// --- Data Encryption / Decryption ---

/**
 * Encrypts a JavaScript object with a password. Generates a new salt.
 * @param {string} password - The password to encrypt with.
 * @param {object} data - The JSON-serializable object to encrypt.
 * @returns {Promise<string>} A JSON string containing the base64-encoded salt, iv, and ciphertext.
 */
const encryptDataWithPassword = async (password, data) => {
    const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
    const key = await deriveKey(password, salt);
    const plaintext = new TextEncoder().encode(JSON.stringify(data));

    const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        plaintext
    );

    return JSON.stringify({
        salt: bufferToBase64(salt),
        iv: bufferToBase64(iv),
        ciphertext: bufferToBase64(ciphertext)
    });
};

/**
 * Decrypts a data blob encrypted with encryptDataWithPassword.
 * @param {string} password - The password to decrypt with.
 * @param {string} encryptedJson - The JSON string from the server.
 * @returns {Promise<object>} The decrypted JavaScript object.
 * @throws Will throw an error if decryption fails (e.g., wrong password).
 */
const decryptDataWithPassword = async (password, encryptedJson) => {
    const { salt, iv, ciphertext } = JSON.parse(encryptedJson);
    const saltBuffer = base64ToBuffer(salt);
    const ivBuffer = base64ToBuffer(iv);
    const ciphertextBuffer = base64ToBuffer(ciphertext);

    const key = await deriveKey(password, saltBuffer);

    const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: ivBuffer },
        key,
        ciphertextBuffer
    );

    return JSON.parse(new TextDecoder().decode(decrypted));
};

/**
 * Re-encrypts a JavaScript object using a password and an existing salt from a previous encryption.
 * @param {string} password - The password to re-encrypt with.
 * @param {string} originalEncryptedJson - The original JSON blob to extract the salt from.
 * @param {object} newData - The new data to encrypt.
 * @returns {Promise<string>} A new JSON string containing the original salt and new iv/ciphertext.
 */
const reEncryptDataWithPassword = async (password, originalEncryptedJson, newData) => {
    const { salt } = JSON.parse(originalEncryptedJson); // Only need the original salt
    const saltBuffer = base64ToBuffer(salt);
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH)); // Always use a new IV
    const key = await deriveKey(password, saltBuffer);
    const plaintext = new TextEncoder().encode(JSON.stringify(newData));

    const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        plaintext
    );

    return JSON.stringify({
        salt: salt, // Re-use the original base64 salt string
        iv: bufferToBase64(iv),
        ciphertext: bufferToBase64(ciphertext)
    });
};


// --- File Encryption / Decryption ---

const generateFileKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
const exportKey = async (key) => bufferToBase64(await crypto.subtle.exportKey('raw', key));
const importKey = (keyBase64) => crypto.subtle.importKey('raw', base64ToBuffer(keyBase64), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);

/**
 * Encrypts a file buffer with a given CryptoKey.
 * @param {CryptoKey} key - The key to use for encryption.
 * @param {ArrayBuffer} fileBuffer - The raw file data.
 * @returns {Promise<ArrayBuffer>} The encrypted file data, prefixed with its IV.
 */
const encryptFile = async (key, fileBuffer) => {
    const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, fileBuffer);
    
    // Prepend the IV to the ciphertext for storage
    const result = new Uint8Array(IV_LENGTH + ciphertext.byteLength);
    result.set(iv, 0);
    result.set(new Uint8Array(ciphertext), IV_LENGTH);
    return result.buffer;
};

/**
 * Decrypts a file buffer encrypted with encryptFile.
 * @param {CryptoKey} key - The key to use for decryption.
 * @param {ArrayBuffer} encryptedBuffer - The encrypted data, with IV prepended.
 * @returns {Promise<ArrayBuffer>} The original decrypted file data.
 */
const decryptFile = async (key, encryptedBuffer) => {
    // Extract the IV from the start of the buffer
    const iv = encryptedBuffer.slice(0, IV_LENGTH);
    const ciphertext = encryptedBuffer.slice(IV_LENGTH);

    return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
};


