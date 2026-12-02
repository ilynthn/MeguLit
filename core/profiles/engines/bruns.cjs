// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Bruns exposes text through GDI. The E578 replay loses the text window
// without a dialogue visibility notification when the player hides the box.
module.exports={engine:'bruns',settings:{page:{probeDialogRecovery:true}}};
