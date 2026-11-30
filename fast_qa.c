#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/*
 * fast_qa.c - Native C99 Ultra-Fast CSAT Text & Security Scanner
 * Reads UTF-8 text from stdin and outputs JSON metrics in < 1ms.
 */

static int count_substr(const char *haystack, const char *needle) {
    int count = 0;
    size_t nlen = strlen(needle);
    if (nlen == 0) return 0;
    const char *p = haystack;
    while ((p = strstr(p, needle)) != NULL) {
        count++;
        p += nlen;
    }
    return count;
}

int main(void) {
    size_t cap = 65536;
    size_t len = 0;
    char *buf = (char *)malloc(cap);
    if (!buf) return 1;

    int c;
    while ((c = getchar()) != EOF) {
        if (len + 1 >= cap) {
            cap *= 2;
            char *nb = (char *)realloc(buf, cap);
            if (!nb) {
                free(buf);
                return 1;
            }
            buf = nb;
        }
        buf[len++] = (char)c;
    }
    buf[len] = '\0';

    const char *extremes[] = {"무조건", "완전히", "오직", "전혀", "절대로"};
    int extreme_hits = 0;
    for (int i = 0; i < 5; i++) {
        extreme_hits += count_substr(buf, extremes[i]);
    }

    int xss_hits = count_substr(buf, "<script") + count_substr(buf, "javascript:");
    int proto_hits = count_substr(buf, "__proto__") + count_substr(buf, "constructor");
    int marker_a = count_substr(buf, "ⓐ");
    int marker_g = count_substr(buf, "㉠");

    printf("{\"ok\":true,\"bytes\":%zu,\"extremeHits\":%d,\"xssHits\":%d,\"protoHits\":%d,\"markerA\":%d,\"markerG\":%d}\n",
           len, extreme_hits, xss_hits, proto_hits, marker_a, marker_g);

    free(buf);
    return 0;
}
