import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.dirname(fileURLToPath(import.meta.url));
// The background remover loads native ONNX files at runtime, so it must not be bundled.
export default { outputFileTracingRoot: root, serverExternalPackages: ["@imgly/background-removal-node", "onnxruntime-node", "sharp"] };
