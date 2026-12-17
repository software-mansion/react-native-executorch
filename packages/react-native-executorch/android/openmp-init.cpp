#include <cstdlib>

// OpenCV's static initializer calls omp_get_max_threads(), which starts the
// bundled libomp while this library is still inside dlopen(). On some devices
// (Pixel 11 on Android 17) libomp's sched_setaffinity() fails and libomp
// aborts the process. Priority 101 runs this before every default-priority
// static initializer in the library. A KMP_AFFINITY set by the app is kept.
__attribute__((constructor(101))) static void disableOpenMPAffinity() {
    setenv("KMP_AFFINITY", "disabled", 0);
}
