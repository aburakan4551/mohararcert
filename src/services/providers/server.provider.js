/**
 * Provider of the managers' trial. Every answer comes from the server, which runs the approval
 * engine, decides who is acting, and sends only what that person may see at that stage.
 */
import { trialLogin, trialLogout, trialUser, trialData } from '../trialSession.js';

const forward = (service, methods) => Object.fromEntries(methods.map(method => [method, (...args) => trialData(`${service}.${method}`, args)]));

export const serverProvider = {
    auth: {
        login: trialLogin,
        getCurrentUser: () => trialUser(),
        logout: trialLogout,
        // Other accounts are not visible to anyone in the trial
        getUsers: async () => {
            const user = await trialUser();
            return user ? [user] : [];
        },
        updateUserRole: async () => { throw new Error('أدوار الحسابات ثابتة في نسخة التجربة'); }
    },
    certificates: {
        ...forward('certificates', ['getAll', 'getById', 'stats', 'create', 'createMany', 'update', 'delete', 'authorizeOutput', 'correct', 'restoreRevision']),
        // The user argument is dropped: the server takes the person from the session
        transitionWorkflow: (id, stage, user, comments) => trialData('certificates.transitionWorkflow', [id, stage, comments]),
        transitionMany: (ids, stage, user, comments) => trialData('certificates.transitionMany', [ids, stage, comments]),
        issue: (id) => trialData('certificates.issue', [id]),
        issueMany: (ids) => trialData('certificates.issueMany', [ids])
    },
    templates: forward('templates', ['getAll', 'getById', 'create', 'update', 'delete', 'rollback']),
    forms: forward('forms', ['getAll', 'getById', 'create', 'update', 'delete', 'recover', 'incrementUsage']),
    assets: forward('assets', ['getAll', 'getById', 'create', 'update', 'delete']),
    settings: forward('settings', ['get', 'getImages', 'update']),
    audit: {
        getAll: () => trialData('audit.getAll'),
        log: (action, user, details = '', targetId = '') => trialData('audit.log', [action, details, targetId])
    },
    notifications: {
        getByUserId: () => trialData('notifications.getMine'),
        markAsRead: (id) => trialData('notifications.markAsRead', [id]),
        markAllAsRead: () => trialData('notifications.markAllAsRead')
    }
};
