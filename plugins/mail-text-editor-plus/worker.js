export default {
    start(api) {
        const formats = new WeakMap()
        api.patch.instead("src/applications/common/api/worker/facades/lazy/MailFacade.ts#MailFacade.prototype.sendDraft", async (_facade, args, next) => {
            const [draft, , , , , format] = args
            if (format !== "html" && format !== "plain") return next(args)
            const mail = [...draft._id]
            args[0] = { ...draft, _id: mail }
            formats.set(mail, format)
            try {
                return await next(args)
            } finally {
                formats.delete(mail)
            }
        })
        api.patch.before("src/entities/tutanota/TypeRefs.ts#createSendDraftData", (_receiver, [data]) => {
            const format = formats.get(data.mail)
            if (format !== undefined) {
                data.plaintext = format === "plain"
                data.parameters.plaintext = data.plaintext
            }
        })
    },
}
