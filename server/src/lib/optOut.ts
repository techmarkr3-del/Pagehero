/** A customer asking for no more campaigns. Only a message that says nothing else counts, so "please stop by at 5" stays an ordinary one. */
export const STOP = /^\s*(stop|stop all|stopall|unsubscribe|opt ?out|stop messag(es|ing)( me)?)\s*[.!]*\s*$/i;
