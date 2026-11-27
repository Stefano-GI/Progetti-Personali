#include "matmul.h"
#include <stdlib.h>
#include <math.h>

void matvec_f32(const float *W, const float *x, float *y,
                 int64_t out_dim, int64_t in_dim) {
    for (int64_t r = 0; r < out_dim; r++) {
        const float *row = W + r * in_dim;
        float acc = 0.0f;
        for (int64_t c = 0; c < in_dim; c++) {
            acc += row[c] * x[c];
        }
        y[r] = acc;
    }
}

void matvec_f32_sparse(const float *W, const float *x, float *y,
                        int64_t out_dim, int64_t in_dim,
                        float threshold, int64_t *active_cols_out) {
    int64_t *idx = (int64_t *)malloc(in_dim * sizeof(int64_t));
    float *xv = (float *)malloc(in_dim * sizeof(float));
    int64_t nactive = 0;
    for (int64_t c = 0; c < in_dim; c++) {
        if (fabsf(x[c]) > threshold) {
            idx[nactive] = c;
            xv[nactive] = x[c];
            nactive++;
        }
    }

    for (int64_t r = 0; r < out_dim; r++) {
        const float *row = W + r * in_dim;
        float acc = 0.0f;
        for (int64_t k = 0; k < nactive; k++) {
            acc += row[idx[k]] * xv[k];
        }
        y[r] = acc;
    }

    if (active_cols_out) *active_cols_out = nactive;
    free(idx);
    free(xv);
}

void matvec_q8(const block_q8 *W, const float *x, float *y,
                int64_t out_dim, int64_t in_dim) {
    int64_t nb = in_dim / QK;

    /* Quantizziamo il vettore x una sola volta: e' condiviso da tutte le righe. */
    block_q8 *xq = (block_q8 *)malloc(nb * sizeof(block_q8));
    quantize_row_q8(x, xq, in_dim);

    for (int64_t r = 0; r < out_dim; r++) {
        const block_q8 *wrow = W + r * nb;
        float acc = 0.0f;
        for (int64_t b = 0; b < nb; b++) {
            const int8_t *wq = wrow[b].q;
            const int8_t *vq = xq[b].q;
            int32_t dot = 0;
            for (int i = 0; i < QK; i++) {
                dot += (int32_t)wq[i] * (int32_t)vq[i];
            }
            /* la scala di blocco di W e quella di x si moltiplicano per
             * riportare il risultato int32 a float */
            acc += (float)dot * wrow[b].scale * xq[b].scale;
        }
        y[r] = acc;
    }

    free(xq);
}
