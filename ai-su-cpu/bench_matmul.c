#include "matmul.h"
#include "quant.h"
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <math.h>

static double now_sec(void) {
    return (double)clock() / (double)CLOCKS_PER_SEC;
}

static float randf(void) {
    return ((float)rand() / (float)RAND_MAX) * 2.0f - 1.0f;
}

int main(int argc, char **argv) {
    int64_t out_dim = argc > 1 ? atoll(argv[1]) : 4096;
    int64_t in_dim  = argc > 2 ? atoll(argv[2]) : 4096;
    int reps        = argc > 3 ? atoi(argv[3]) : 20;

    if (in_dim % QK != 0) {
        fprintf(stderr, "in_dim deve essere multiplo di %d\n", QK);
        return 1;
    }

    srand(42);

    float *W = malloc((size_t)out_dim * in_dim * sizeof(float));
    float *x = malloc((size_t)in_dim * sizeof(float));
    float *y_f32 = malloc((size_t)out_dim * sizeof(float));
    float *y_q8  = malloc((size_t)out_dim * sizeof(float));

    for (int64_t i = 0; i < out_dim * in_dim; i++) W[i] = randf() * 0.05f;
    for (int64_t i = 0; i < in_dim; i++) x[i] = randf();

    int64_t nb = in_dim / QK;
    block_q8 *Wq = malloc((size_t)out_dim * nb * sizeof(block_q8));
    for (int64_t r = 0; r < out_dim; r++) {
        quantize_row_q8(W + r * in_dim, Wq + r * nb, in_dim);
    }

    /* correttezza: confronto errore medio tra f32 e q8 */
    matvec_f32(W, x, y_f32, out_dim, in_dim);
    matvec_q8(Wq, x, y_q8, out_dim, in_dim);

    double mae = 0.0, ref_mag = 0.0;
    for (int64_t i = 0; i < out_dim; i++) {
        mae += fabs(y_f32[i] - y_q8[i]);
        ref_mag += fabs(y_f32[i]);
    }
    mae /= out_dim;
    double rel_err = ref_mag > 0 ? (mae * out_dim) / ref_mag : 0.0;

    /* benchmark tempo: f32 */
    double t0 = now_sec();
    for (int i = 0; i < reps; i++) matvec_f32(W, x, y_f32, out_dim, in_dim);
    double t_f32 = (now_sec() - t0) / reps;

    /* benchmark tempo: q8 */
    t0 = now_sec();
    for (int i = 0; i < reps; i++) matvec_q8(Wq, x, y_q8, out_dim, in_dim);
    double t_q8 = (now_sec() - t0) / reps;

    double flops = 2.0 * (double)out_dim * (double)in_dim; /* mul+add per elemento */
    double gflops_f32 = flops / t_f32 / 1e9;
    double gflops_q8  = flops / t_q8 / 1e9;

    size_t bytes_f32 = (size_t)out_dim * in_dim * sizeof(float);
    size_t bytes_q8  = (size_t)out_dim * nb * sizeof(block_q8);

    printf("dims: out=%lld in=%lld reps=%d\n", (long long)out_dim, (long long)in_dim, reps);
    printf("errore relativo q8 vs f32: %.5f%%\n", rel_err * 100.0);
    printf("---\n");
    printf("f32: %.3f ms/call  %.2f GFLOPS  mem=%.2f MB\n",
           t_f32 * 1000.0, gflops_f32, bytes_f32 / 1e6);
    printf("q8 : %.3f ms/call  %.2f GFLOPS  mem=%.2f MB\n",
           t_q8 * 1000.0, gflops_q8, bytes_q8 / 1e6);
    printf("---\n");
    printf("speedup q8 vs f32: %.2fx\n", t_f32 / t_q8);
    printf("riduzione memoria: %.2fx\n", (double)bytes_f32 / (double)bytes_q8);

    free(W); free(x); free(y_f32); free(y_q8); free(Wq);
    return 0;
}
