package app.vaultwoven.mobile

import org.junit.Assert.*
import org.junit.Test

class AlbumTest {
    @Test fun scopeAndType() {
        assertFalse(included(emptySet(), "camera", "image/jpeg", true))
        assertFalse(included(setOf("other"), "camera", "image/png", true))
        assertTrue(included(setOf("camera"), "camera", "image/jpeg", false))
        assertFalse(included(setOf("*"), "camera", "video/mp4", false))
        assertTrue(included(setOf("*"), "camera", "video/mp4", true))
        assertFalse(included(setOf("*"), "camera", "application/pdf", true))
    }
}
