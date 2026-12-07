/*
 * InfinityOS baseline YARA rules.
 *
 * These rules intentionally use behaviour markers rather than file names.
 * They are a starting point: add organisation-specific rules in
 * ~/.config/infinityos/security/rules/ from the Security centre.
 */

rule Infinity_Suspicious_PowerShell_Encoded
{
    meta:
        description = "PowerShell with an encoded command or hidden window"
        severity = "medium"
    strings:
        $ps = "powershell" nocase
        $enc = "-encodedcommand" nocase
        $enc_short = "-enc " nocase
        $hidden = "-windowstyle hidden" nocase
    condition:
        $ps and ($enc or $enc_short or $hidden)
}

rule Infinity_Crypto_Miner_Markers
{
    meta:
        description = "Common cryptocurrency miner markers"
        severity = "high"
    strings:
        $stratum = "stratum+tcp://" nocase
        $stratum_ssl = "stratum+ssl://" nocase
        $xmrig = "xmrig" nocase
        $minerd = "minerd" nocase
        $randomx = "randomx" nocase
    condition:
        2 of them
}

rule Infinity_Reverse_Shell_Markers
{
    meta:
        description = "Shell construct often used for a reverse shell"
        severity = "high"
    strings:
        $devtcp = "/dev/tcp/" nocase
        $bash_i = "bash -i" nocase
        $nc_e = "nc -e" nocase
        $ncat_e = "ncat -e" nocase
        $socat_exec = "socat exec:" nocase
    condition:
        any of them
}

rule Infinity_Credential_Exfiltration_Markers
{
    meta:
        description = "Reads common credential stores and sends them out"
        severity = "high"
    strings:
        $shadow = "/etc/shadow"
        $passwd = "/etc/passwd"
        $ssh = ".ssh/id_rsa"
        $curl = "curl -" nocase
        $wget = "wget --" nocase
    condition:
        ($shadow or $ssh) and ($curl or $wget)
}

rule Infinity_Obfuscated_ELF_Launcher
{
    meta:
        description = "ELF binary that embeds a base64 blob and a shell"
        severity = "low"
    strings:
        $elf = { 7F 45 4C 46 }
        $b64 = "base64 -d" nocase
        $eval = "eval " nocase
    condition:
        $elf at 0 and ($b64 or $eval)
}
