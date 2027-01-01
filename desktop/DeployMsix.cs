using System;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Xml;
using Windows.ApplicationModel;
using Windows.Management.Deployment;

// Only included in the MSIX. The running package supplies the trusted identity.
internal static class DeployMsix
{
    private static void Verify(ZipArchive package, string name, string publisher, Version version)
    {
        var entry = package.GetEntry("AppxManifest.xml");
        if (entry == null || entry.Length > 1048576)
            throw new InvalidDataException("Invalid MSIX manifest.");
        var doc = new XmlDocument { XmlResolver = null };
        var settings = new XmlReaderSettings {
            DtdProcessing = DtdProcessing.Prohibit, MaxCharactersInDocument = 1048576, XmlResolver = null
        };
        using (var input = entry.Open())
        using (var reader = XmlReader.Create(input, settings))
            doc.Load(reader);
        var ns = new XmlNamespaceManager(doc.NameTable);
        ns.AddNamespace("m", "http://schemas.microsoft.com/appx/manifest/foundation/windows10");
        var ids = doc.SelectNodes("/m:Package/m:Identity", ns);
        var id = ids.Count == 1 ? ids[0] as XmlElement : null;
        if (id == null || id.GetAttribute("Name") != name || id.GetAttribute("Publisher") != publisher ||
            id.GetAttribute("ProcessorArchitecture") != "x64" || id.GetAttribute("Version") != version.ToString())
            throw new InvalidDataException("MSIX identity mismatch.");
    }

    private static void Apply(string[] args)
    {
        if (args.Length != 4 || (args[0] != "--verify-test" && args[0] != "--update"))
            throw new ArgumentException("Invalid update request.");
        var path = Path.GetFullPath(args[1]);
        var uri = new Uri(path);
        if (!uri.IsFile || uri.IsUnc || !path.EndsWith(".msix", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Expected a local MSIX.");
        var version = new Version(args[2]);
        // Keep a read-only share until deployment completes.
        using (var stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read))
        using (var hash = SHA256.Create())
        {
            var digest = BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "");
            if (!digest.Equals(args[3], StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Package digest mismatch.");
            stream.Position = 0;
            using (var package = new ZipArchive(stream, ZipArchiveMode.Read, true))
            {
                if (args[0] == "--verify-test")
                {
                    Verify(package, "EngineeringStudio.PackagingTest", "CN=Engineering Studio Packaging Test", version);
                    return;
                }
                var installed = Package.Current;
                var v = installed.Id.Version;
                if (installed.Id.Name != "EngineeringStudio.Desktop" || installed.IsDevelopmentMode ||
                    (installed.SignatureKind != PackageSignatureKind.Developer &&
                     installed.SignatureKind != PackageSignatureKind.Enterprise) ||
                    version <= new Version(v.Major, v.Minor, v.Build, v.Revision))
                    throw new InvalidDataException("Ineligible installed package.");
                Verify(package, installed.Id.Name, installed.Id.Publisher, version);
                if (package.GetEntry("AppxSignature.p7x") == null)
                    throw new InvalidDataException("Missing MSIX signature.");
            }
            // Windows verifies the signature and enforces deployment policy. Never force a quit.
            var options = new AddPackageOptions { DeferRegistrationWhenPackagesAreInUse = true };
            var operation = new PackageManager().AddPackageByUriAsync(uri, options);
            using (var finished = new System.Threading.ManualResetEvent(false))
            {
                operation.Completed = (op, status) => finished.Set();
                finished.WaitOne();
                var result = operation.GetResults();
                if (result.ExtendedErrorCode != null) throw result.ExtendedErrorCode;
            }
        }
    }

    [MTAThread]
    private static int Main(string[] args)
    {
        try { Apply(args); return 0; }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
