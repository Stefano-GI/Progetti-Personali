#include "quant.h"
#include <math.h>

void quantize_row_q8(const float *x, block_q8 *out, int64_t n) {
    int64_t nb = n / QK;
    for (int64_t b = 0; b < nb; b++) {
        const float *xb = x + b * QK;
        float amax = 0.0f;
        for (int i = 0; i < QK; i++) {
            float v = fabsf(xb[i]);
            if (v > amax) amax = v;
        }
        /* 127 perche' int8_t va da -128 a 127, usiamo range simmetrico */
        float scale = amax > 0.0f ? amax / 127.0f : 1.0f;
        float inv_scale = scale > 0.0f ? 1.0f / scale : 0.0f;

        out[b].scale = scale;
        for (int i = 0; i < QK; i++) {
            int32_t qv = (int32_t)lroundf(xb[i] * inv_scale);
            if (qv > 127) qv = 127;
            if (qv < -127) qv = -127;
            out[b].q[i] = (int8_t)qv;
        }
    }
}

void dequantize_row_q8(const block_q8 *in, float *out, int64_t n) {
    int64_t nb = n / QK;
    for (int64_t b = 0; b < nb; b++) {
        float scale = in[b].scale;
        const int8_t *qb = in[b].q;
        float *xb = out + b * QK;
        for (int i = 0; i < QK; i++) {
            xb[i] = qb[i] * scale;
        }
    }
}
