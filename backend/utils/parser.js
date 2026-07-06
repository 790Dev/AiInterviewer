import pdf from "pdf-parse";
import mammoth from "mammoth";

export async function parseResume(buffer, mimetype) {
    if (mimetype === "application/pdf" || mimetype.includes("pdf")) {
        const data = await pdf(buffer);
        return data.text;
    } else if (
        mimetype === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || 
        mimetype.includes("docx") || 
        mimetype.includes("officedocument")
    ) {
        const result = await mammoth.extractRawText({ buffer: buffer });
        return result.value;
    } else {
        throw new Error("Unsupported file type. Please upload a PDF or DOCX file.");
    }
}
