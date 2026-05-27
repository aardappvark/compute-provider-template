/**
 * Echo provider — the simplest possible Compute provider.
 *
 * Returns a structured-extraction-shaped stub regardless of input.
 * Useful for:
 *   - Local development (do my routes work?)
 *   - Smoke testing the marketplace's audit pipeline (does L1 reject
 *     this for being wrong?)
 *   - Documentation (what shape does a handler return?)
 *
 * NEVER use in production — every invocation will fail L1 audit
 * because the output isn't derived from the input.
 *
 * To run:
 *   cd compute-provider-template
 *   IL_KEY=il_test... npm run start
 *   # In another shell:
 *   npm run smoke
 */

import type {
  InvocationRequest,
  InvocationResponse,
} from '../../src/types.js';

export async function handleInvocation(
  req: InvocationRequest,
): Promise<InvocationResponse> {
  const startTime = Date.now();

  // Echo: produce minimal output matching the requested task type's
  // expected shape, just enough that the marketplace's L1 schema
  // validation doesn't reject the response itself. L2/L3 will of
  // course flag the content as wrong, but that's the point — we
  // want to see the audit pipeline work.
  let output: unknown;
  switch (req.taskType) {
    case 'embedding':
      output = {
        embedding: new Array(1536).fill(0.0001),
        model: 'echo/0',
        dimensions: 1536,
      };
      break;
    case 'classification':
      output = {
        labels: [{ label: 'echo', confidence: 0.9 }],
      };
      break;
    case 'json-extraction':
    case 'extraction':
      output = {
        echo: req.input.slice(0, 200),
        producedBy: 'echo-provider',
      };
      break;
    case 'structured-markdown':
      output = {
        sections: [
          {
            title: 'Summary',
            content: req.input.slice(0, 200),
            wordCount: req.input.slice(0, 200).split(/\s+/).length,
          },
        ],
      };
      break;
    case 'code-generation':
      output = {
        language: 'typescript',
        files: [
          {
            path: 'echo.ts',
            content: `// echo-provider — would replace with real codegen\nconsole.log(${JSON.stringify(req.input.slice(0, 100))});`,
          },
        ],
      };
      break;
  }

  return {
    invocationId: req.invocationId,
    output,
    costUsdCents: 1,
    providerLatencyMs: Date.now() - startTime,
    metadata: {
      providerVersion: '@inferlane/compute-provider-template/examples/echo-provider@0.1.0',
    },
  };
}
