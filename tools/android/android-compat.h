/* Was Git beim Übersetzen erwartet und Bionic, die C-Bibliothek von Android, nicht hat. */
#ifndef MYCEL_ANDROID_COMPAT_H
#define MYCEL_ANDROID_COMPAT_H

/* Android kann Threads nicht abbrechen; Git schaltet das nur um den Start von Programmen aus. */
#define PTHREAD_CANCEL_DISABLE 1
static inline int pthread_setcancelstate(int state, int *old)
{
	(void)state;
	if (old)
		*old = 0;
	return 0;
}

#endif
