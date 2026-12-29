import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  serverExternalPackages: [
    "@huggingface/transformers",
    "onnxruntime-node",
    "sharp",
  ],
  outputFileTracingIncludes: {
    "/api/**/*": [
      "./node_modules/@huggingface/transformers/**/*",
      "./node_modules/@huggingface/tokenizers/**/*",
      "./node_modules/@huggingface/jinja/**/*",
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/onnxruntime-common/**/*",
      "./node_modules/onnxruntime-web/**/*",
      "./node_modules/adm-zip/**/*",
      "./node_modules/global-agent/**/*",
      "./node_modules/matcher/**/*",
      "./node_modules/escape-string-regexp/**/*",
      "./node_modules/serialize-error/**/*",
      "./node_modules/define-data-property/**/*",
      "./node_modules/define-properties/**/*",
      "./node_modules/es-define-property/**/*",
      "./node_modules/es-errors/**/*",
      "./node_modules/globalthis/**/*",
      "./node_modules/gopd/**/*",
      "./node_modules/guid-typescript/**/*",
      "./node_modules/has-property-descriptors/**/*",
      "./node_modules/object-keys/**/*",
      "./node_modules/platform/**/*",
      "./node_modules/flatbuffers/**/*",
      "./node_modules/protobufjs/**/*",
      "./node_modules/@protobufjs/**/*",
      "./node_modules/long/**/*",
      "./node_modules/sharp/**/*",
      "./node_modules/@img/**/*",
    ],
  },
};

export default nextConfig;
