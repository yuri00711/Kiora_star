const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "dist");
const requiredArtwork = [
    "assets/art/kiora-ring-sky.jpg",
    "assets/art/kiora-note-lake.jpg"
];

for (const relative of requiredArtwork) {
    let directory = root;
    for (const segment of relative.split("/")) {
        if (!fs.readdirSync(directory).includes(segment)) {
            throw new Error(`Missing or incorrectly cased public artwork: ${relative}`);
        }
        directory = path.join(directory, segment);
    }
    const bytes = fs.readFileSync(directory);
    if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
        throw new Error(`Public artwork is not a complete JPEG: ${relative}`);
    }
}

function copyTopLevel(relative, extensions) {
    const source = path.join(root, relative);
    const destination = path.join(output, relative);
    fs.mkdirSync(destination, { recursive: true });
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
        if (entry.isFile() && extensions.has(path.extname(entry.name))) {
            fs.copyFileSync(path.join(source, entry.name), path.join(destination, entry.name));
        }
    }
}

copyTopLevel(".", new Set([".html", ".css", ".js"]));
copyTopLevel("kiora", new Set([".css", ".js"]));
fs.cpSync(path.join(root, "assets"), path.join(output, "assets"), { recursive: true });
console.log(`Kiora static output: ${output}`);
