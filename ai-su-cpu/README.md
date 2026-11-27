# Progetto Prova AI su CPU

Un esperimento per far girare modelli linguistici grandi su un normale processore, senza scheda grafica, anche con poca memoria. Ho scritto da zero in C il pezzo che pesa di più, cioè la moltiplicazione matrice per vettore con numeri quantizzati a 8 bit.

Su una matrice 4096x4096 è circa 17 volte più veloce della versione a virgola mobile, usa 3,5 volte meno memoria e sbaglia meno dell'1%.

Ho poi provato altre idee (attivazioni "spente", più thread, decodifica speculativa) e misurato i risultati su modelli veri come DeepSeek e Qwen.

Qui ci sono i file principali: la quantizzazione, la moltiplicazione e il benchmark. I modelli, i log e il resto non sono inclusi.

Tecnologie: C, Python, llama.cpp per i confronti.

Stato: esperimento in corso.
