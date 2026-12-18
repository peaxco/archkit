import { Socket } from 'node:net'

/**
 * Loaded into the tests while archkit breaks a backend's code to see whether they notice. Without a permission check, a test
 * may reach code it never reached before, such as a call to a payment provider. So only this machine can be reached. Files
 * and other programs are not kept away: this is about the network.
 */
const HERE = /^(?:localhost|.+\.localhost|127(?:\.\d+){3}|0\.0\.0\.0|::1?)$/

const connect = Socket.prototype.connect

Socket.prototype.connect = function connectHere(...args) {
	const host = hostOf(args)
	if (HERE.test(host)) {
		return connect.apply(this, args)
	}
	const refused = new Error(`archkit keeps tests off the network while it breaks code, and this one wants ${host}`)
	process.nextTick(() => this.destroy(refused))
	return this
}

/** connect(options), connect(port, host) and connect(path). node:net itself passes its arguments on as one list. */
function hostOf(args) {
	const [target, host] = Array.isArray(args[0]) ? args[0] : args
	if (typeof target === 'object' && target !== null) {
		return target.path === undefined || target.path === null ? (target.host ?? 'localhost') : 'localhost'
	}
	return typeof host === 'string' ? host : 'localhost'
}
